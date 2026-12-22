import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Hash,
  Lock,
  Radio,
  RotateCcw,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  InventoryRecord,
  InventorySessionState,
  InventorySex,
  InventoryStageIndex,
} from '../types/inventory';
import type { IdType, SessionInfo } from '../types/vet';
import {
  calculateInventoryStatistics,
  findDuplicateInventoryAnimal,
  getNextInventorySnNumber,
  getStageLabel,
  getStageOptions,
} from '../utils/inventoryLogic';
import { generateInventoryReportPdf } from '../utils/inventoryPdfGenerator';
import {
  playDuplicateAlertBeep,
  playRfidBeep,
  playSaveSuccessBeep,
} from '../utils/soundEngine';
import { extractRfidLast6, formatAnimalIdUI, formatDateDisplay } from '../utils/vetLogic';

interface InventoryScreenProps {
  session: SessionInfo;
  inventoryState: InventorySessionState;
  onOpenActivitySelector: () => void;
  onToggleSound: () => void;
  onSetBurstMode: (
    enabled: boolean,
    lockTemplate?: { sex: InventorySex; stageIndex: InventoryStageIndex }
  ) => void;
  onSaveAnimal: (
    record: Omit<InventoryRecord, 'id' | 'createdAt'>,
    existingId?: string
  ) => void;
  onDeleteAnimal: (id: string) => void;
  onResetInventory: () => void;
}

interface DuplicateAlertState {
  idType: IdType;
  idValue: string;
  existingAnimal: InventoryRecord;
}

export const InventoryScreen: React.FC<InventoryScreenProps> = ({
  session,
  inventoryState,
  onOpenActivitySelector,
  onToggleSound,
  onSetBurstMode,
  onSaveAnimal,
  onDeleteAnimal,
  onResetInventory,
}) => {
  const { animals, settings } = inventoryState;
  const { soundEnabled, burstMode, lockedSex, lockedStageIndex } = settings;

  const stats = useMemo(
    () => calculateInventoryStatistics(animals, session.species),
    [animals, session.species]
  );

  // Estado del formulario actual: Sexo -> Etapa Etaria (mapeo espejo 1 a 1)
  const [idType, setIdType] = useState<IdType | null>(null);
  const [idValue, setIdValue] = useState('');
  const [selectedSex, setSelectedSex] = useState<InventorySex | null>(() =>
    burstMode ? lockedSex : null
  );
  const [selectedStageIndex, setSelectedStageIndex] =
    useState<InventoryStageIndex | null>(() => (burstMode ? lockedStageIndex : null));
  const [note, setNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const stageOptions = useMemo(
    () => (selectedSex ? getStageOptions(session.species, selectedSex) : []),
    [selectedSex, session.species]
  );

  // Captura HID RFID / Manual
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [rfidBuffer, setRfidBuffer] = useState('');
  const rfidInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const noteInputRef = useRef<HTMLInputElement | null>(null);
  const windowScanBufferRef = useRef('');
  const windowScanTimerRef = useRef<number | null>(null);
  const rfidIdleTimerRef = useRef<number | null>(null);

  // Alertas y retroalimentación
  const [duplicateAlert, setDuplicateAlert] = useState<DuplicateAlertState | null>(null);
  const [validationMessage, setValidationMessage] = useState('');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [flashKey, setFlashKey] = useState(0);

  // Modal de reinicio exclusivo de inventario
  const [resetModalOpen, setResetModalOpen] = useState(false);

  // Exportación PDF
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [generatedPdf, setGeneratedPdf] = useState<{
    blob: Blob;
    filename: string;
  } | null>(null);

  const focusRfidFieldSafely = useCallback(() => {
    if (rfidInputRef.current && !manualOpen) {
      rfidInputRef.current.focus({ preventScroll: true });
    }
  }, [manualOpen]);

  // Autoenfocar lector RFID al entrar en la pantalla
  useEffect(() => {
    const timer = window.setTimeout(() => {
      focusRfidFieldSafely();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusRfidFieldSafely]);

  const commitInventorySave = useCallback(
    (params: {
      saveIdType: IdType;
      saveIdValue: string;
      saveSex: InventorySex;
      saveStageIndex: InventoryStageIndex;
      saveNote: string;
      targetEditingId?: string | null;
    }) => {
      const resolvedLabel = getStageLabel(
        session.species,
        params.saveSex,
        params.saveStageIndex
      );

      const payload: Omit<InventoryRecord, 'id' | 'createdAt'> = {
        idType: params.saveIdType,
        idValue: params.saveIdValue.trim(),
        sex: params.saveSex,
        stageIndex: params.saveStageIndex,
        categoryLabel: resolvedLabel,
        note: params.saveNote.trim(),
      };

      onSaveAnimal(payload, params.targetEditingId ?? undefined);
      playSaveSuccessBeep(soundEnabled);

      const idLabel = formatAnimalIdUI(payload.idType, payload.idValue);
      setLastSavedLabel(
        params.targetEditingId
          ? `Actualizado: ${idLabel} · ${resolvedLabel}`
          : `Guardado: ${idLabel} · ${resolvedLabel}`
      );
      setFlashKey((k) => k + 1);
      setValidationMessage('');
      setDuplicateAlert(null);
      setIdType(null);
      setIdValue('');
      setRfidBuffer('');
      setManualOpen(false);
      setManualValue('');
      setNote('');

      if (params.targetEditingId) {
        setEditingId(null);
      }

      if (burstMode && lockedSex !== null && lockedStageIndex !== null) {
        setSelectedSex(lockedSex);
        setSelectedStageIndex(lockedStageIndex);
      } else {
        setSelectedSex(null);
        setSelectedStageIndex(null);
      }

      window.setTimeout(() => {
        focusRfidFieldSafely();
      }, 40);
    },
    [
      burstMode,
      focusRfidFieldSafely,
      lockedSex,
      lockedStageIndex,
      onSaveAnimal,
      session.species,
      soundEnabled,
    ]
  );

  const handleResolvedIdentifier = useCallback(
    (
      nextIdType: IdType,
      nextIdValue: string,
      bypassDuplicateCheck = false
    ) => {
      const existing = bypassDuplicateCheck
        ? undefined
        : findDuplicateInventoryAnimal(animals, nextIdType, nextIdValue, editingId);

      if (existing) {
        playDuplicateAlertBeep(soundEnabled);
        setDuplicateAlert({
          idType: nextIdType,
          idValue: nextIdValue,
          existingAnimal: existing,
        });
        setIdType(nextIdType);
        setIdValue(nextIdValue);
        return;
      }

      setDuplicateAlert(null);
      setValidationMessage('');

      // En Modo Rápido / Ráfaga (sin edición activa): auto-guardado instantáneo con plantilla fija
      if (burstMode && !editingId && lockedSex !== null && lockedStageIndex !== null) {
        commitInventorySave({
          saveIdType: nextIdType,
          saveIdValue: nextIdValue,
          saveSex: lockedSex,
          saveStageIndex: lockedStageIndex,
          saveNote: '',
        });
        return;
      }

      playRfidBeep(soundEnabled);
      setIdType(nextIdType);
      setIdValue(nextIdValue);
    },
    [
      animals,
      burstMode,
      commitInventorySave,
      editingId,
      lockedSex,
      lockedStageIndex,
      soundEnabled,
    ]
  );

  const handleIncomingRfidScan = useCallback(
    (rawString: string) => {
      const last6 = extractRfidLast6(rawString);
      setRfidBuffer('');
      if (!last6) return;
      handleResolvedIdentifier('chip', last6);
    },
    [handleResolvedIdentifier]
  );

  // Listener global HID para bastón RFID Bluetooth cuando el foco no está en otros inputs de texto
  useEffect(() => {
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl === manualInputRef.current ||
        activeEl === noteInputRef.current ||
        activeEl === rfidInputRef.current
      ) {
        return;
      }
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Enter') {
        const buffered = windowScanBufferRef.current;
        windowScanBufferRef.current = '';
        if (windowScanTimerRef.current) {
          window.clearTimeout(windowScanTimerRef.current);
          windowScanTimerRef.current = null;
        }
        if (buffered.replace(/\D/g, '').length >= 4) {
          e.preventDefault();
          handleIncomingRfidScan(buffered);
        }
        return;
      }

      if (e.key.length === 1 && /[\dA-Za-z\-_:]/.test(e.key)) {
        windowScanBufferRef.current += e.key;
        if (windowScanTimerRef.current) {
          window.clearTimeout(windowScanTimerRef.current);
        }
        windowScanTimerRef.current = window.setTimeout(() => {
          const digits = windowScanBufferRef.current.replace(/\D/g, '');
          if (digits.length >= 6) {
            const payload = windowScanBufferRef.current;
            windowScanBufferRef.current = '';
            handleIncomingRfidScan(payload);
          } else {
            windowScanBufferRef.current = '';
          }
        }, 180);
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown);
      if (windowScanTimerRef.current) window.clearTimeout(windowScanTimerRef.current);
    };
  }, [handleIncomingRfidScan]);

  const handleRfidInputChange = (val: string) => {
    setRfidBuffer(val);
    if (rfidIdleTimerRef.current) {
      window.clearTimeout(rfidIdleTimerRef.current);
    }
    const digits = val.replace(/\D/g, '');
    if (digits.length >= 6) {
      rfidIdleTimerRef.current = window.setTimeout(() => {
        handleIncomingRfidScan(val);
      }, 240);
    }
  };

  const handleRfidInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (rfidIdleTimerRef.current) {
        window.clearTimeout(rfidIdleTimerRef.current);
      }
      handleIncomingRfidScan(rfidBuffer);
    }
  };

  const handleConfirmManualId = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualValue.replace(/\D/g, '').trim();
    if (!cleaned) return;
    setManualOpen(false);
    setManualValue('');
    handleResolvedIdentifier('manual', cleaned);
  };

  const handleAssignSN = () => {
    const nextSn = String(getNextInventorySnNumber(animals));
    setManualOpen(false);
    setManualValue('');
    handleResolvedIdentifier('sn', nextSn, true);
  };

  const handleClearId = () => {
    setIdType(null);
    setIdValue('');
    setDuplicateAlert(null);
    setRfidBuffer('');
    window.setTimeout(() => focusRfidFieldSafely(), 20);
  };

  // Selector de Sexo con mutación espejo 1 a 1 sobre selectedStageIndex
  const handleSelectSex = (nextSex: InventorySex) => {
    setValidationMessage('');
    setSelectedSex(nextSex);

    if (burstMode && !editingId && selectedStageIndex !== null) {
      onSetBurstMode(true, { sex: nextSex, stageIndex: selectedStageIndex });
    }
  };

  // Selector de Etapa Etaria (0..3) bajo el sexo activo
  const handleSelectStage = (stageIndex: InventoryStageIndex) => {
    if (!selectedSex) return;
    setValidationMessage('');
    setSelectedStageIndex(stageIndex);

    if (burstMode && !editingId) {
      onSetBurstMode(true, { sex: selectedSex, stageIndex });
    }
  };

  const handleToggleBurstMode = () => {
    if (editingId) {
      setValidationMessage(
        'Finaliza o cancela la edición actual antes de cambiar el Modo Rápido.'
      );
      return;
    }

    if (!burstMode) {
      // Activando / Reactivando Modo Rápido:
      // Si existe plantilla en memoria tras pausar y el formulario quedó limpio (o parcial),
      // restaura automáticamente lockedSex y lockedStageIndex; si no había plantilla previa,
      // exige selectedSex y selectedStageIndex completos.
      const hasFormSelection = selectedSex !== null && selectedStageIndex !== null;
      const hasStoredLock = lockedSex !== null && lockedStageIndex !== null;

      const targetSex = hasFormSelection
        ? selectedSex
        : hasStoredLock
          ? lockedSex
          : null;
      const targetStageIndex = hasFormSelection
        ? selectedStageIndex
        : hasStoredLock
          ? lockedStageIndex
          : null;

      if (targetSex === null || targetStageIndex === null) {
        setValidationMessage(
          'Elige primero Sexo y Etapa Etaria para fijar la plantilla de ráfaga.'
        );
        return;
      }

      setSelectedSex(targetSex);
      setSelectedStageIndex(targetStageIndex);
      setNote('');
      setValidationMessage('');
      onSetBurstMode(true, { sex: targetSex, stageIndex: targetStageIndex });
      window.setTimeout(() => focusRfidFieldSafely(), 40);
    } else {
      // Pausando Modo Rápido para atender una excepción:
      // Conserva lockedSex y lockedStageIndex intactos en memoria.
      setValidationMessage('');
      onSetBurstMode(false);
    }
  };

  const handleManualSaveClick = () => {
    if (
      !idType ||
      !idValue.trim() ||
      selectedSex === null ||
      selectedStageIndex === null
    ) {
      setValidationMessage(
        'Completa Identificación, Sexo y Etapa Etaria antes de guardar.'
      );
      return;
    }
    commitInventorySave({
      saveIdType: idType,
      saveIdValue: idValue,
      saveSex: selectedSex,
      saveStageIndex: selectedStageIndex,
      saveNote: note,
      targetEditingId: editingId,
    });
  };

  const handleStartEdit = (record: InventoryRecord) => {
    setEditingId(record.id);
    setIdType(record.idType);
    setIdValue(record.idValue);
    setSelectedSex(record.sex);
    setSelectedStageIndex(record.stageIndex);
    setNote(record.note);
    setDuplicateAlert(null);
    setValidationMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setIdType(null);
    setIdValue('');
    setNote('');
    setDuplicateAlert(null);
    setValidationMessage('');
    if (burstMode && lockedSex !== null && lockedStageIndex !== null) {
      setSelectedSex(lockedSex);
      setSelectedStageIndex(lockedStageIndex);
    } else {
      setSelectedSex(null);
      setSelectedStageIndex(null);
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleExportPdf = async () => {
    if (animals.length === 0) return;
    setIsGeneratingPdf(true);
    setPdfError('');
    try {
      const result = await generateInventoryReportPdf(session, animals);
      setGeneratedPdf(result);
      triggerDownload(result.blob, result.filename);
    } catch (err) {
      console.error(err);
      setPdfError('Ocurrió un error al generar el PDF de inventario.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    if (!generatedPdf) return;
    const file = new File([generatedPdf.blob], generatedPdf.filename, {
      type: 'application/pdf',
    });
    if (
      typeof navigator !== 'undefined' &&
      'canShare' in navigator &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: `Inventario de Rebaño - ${session.farmName}`,
          text: `Informe de inventario (${session.farmName} · ${formatDateDisplay(session.date)})`,
          files: [file],
        });
      } catch {
        // Usuario canceló compartir
      }
    } else {
      triggerDownload(generatedPdf.blob, generatedPdf.filename);
    }
  };

  const showObservationsAndManualSave = !burstMode || editingId !== null;
  const isManualFormReady =
    idType !== null &&
    idValue.trim().length > 0 &&
    selectedSex !== null &&
    selectedStageIndex !== null;

  const activeStageLabel =
    selectedSex !== null && selectedStageIndex !== null
      ? getStageLabel(session.species, selectedSex, selectedStageIndex)
      : null;

  const lockedLabel =
    lockedSex !== null && lockedStageIndex !== null
      ? getStageLabel(session.species, lockedSex, lockedStageIndex)
      : null;

  return (
    <div className="min-h-screen bg-[#F6F7F4] pb-12 text-[#111815]">
      {/* Barra superior fija */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-3 py-2 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={onOpenActivitySelector}
                aria-label="Volver a Actividades"
                title="Volver a Actividades"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Actividades</span>
              </button>

              <div className="min-w-0 truncate">
                <span className="font-display text-sm font-bold text-stone-900 sm:text-base">
                  {session.farmName}
                </span>
                {session.lotName && (
                  <span className="hidden text-xs font-medium text-stone-500 sm:inline">
                    {' '}
                    · {session.lotName}
                  </span>
                )}
                <span className="text-xs font-semibold text-[#146C43]">
                  {' '}
                  · {session.species === 'bufalino' ? 'Bufalino' : 'Bovino'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                aria-label="Sonido RFID"
                title="Sonido RFID"
                className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border px-2 py-1 text-xs font-semibold transition ${
                  soundEnabled
                    ? 'border-stone-800 bg-stone-900 text-white'
                    : 'border-stone-300 bg-white text-stone-600'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                aria-label="Reiniciar inventario"
                title="Reiniciar inventario"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>

              <button
                type="button"
                disabled={animals.length === 0 || isGeneratingPdf}
                onClick={handleExportPdf}
                aria-label="Exportar PDF"
                title="Exportar PDF"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#146C43] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#115937] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isGeneratingPdf ? 'PDF...' : 'Exportar PDF'}
                </span>
                <span className="sm:hidden">{isGeneratingPdf ? '...' : 'PDF'}</span>
              </button>
            </div>
          </div>

          {/* Resumen en vivo compacto: Total, Hembras, Machos y 8 categorías limpias */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-stone-100 pt-2">
            <div className="font-mono-tabular flex items-baseline gap-4">
              <span className="text-lg font-extrabold text-stone-950 sm:text-xl">
                Total: {stats.total}
              </span>
              <span className="text-xs font-bold text-[#146C43] sm:text-sm">
                Hembras: {stats.femaleCount}
              </span>
              <span className="text-xs font-bold text-slate-800 sm:text-sm">
                Machos: {stats.maleCount}
              </span>
            </div>

            <div className="font-mono-tabular flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
              {stats.byCategory.map((cat) => (
                <span
                  key={`${cat.sex}-${cat.stageIndex}`}
                  className={cat.count > 0 ? 'font-bold text-stone-900' : 'text-stone-400'}
                >
                  {cat.label}: {cat.count}
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 pt-3 sm:px-6 sm:pt-5">
        {/* Feedback de PDF descargado */}
        {pdfError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700"
          >
            {pdfError}
          </div>
        )}

        {generatedPdf && (
          <div className="flex flex-col gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#146C43]" aria-hidden="true" />
              <span className="font-mono-tabular text-xs font-bold text-emerald-950">
                PDF listo: {generatedPdf.filename}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => triggerDownload(generatedPdf.blob, generatedPdf.filename)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Descargar
              </button>
              <button
                type="button"
                onClick={handleSharePdf}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Compartir
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* PANEL DE CAPTURA DE INVENTARIO */}
          <section
            key={flashKey}
            aria-label="Panel de conteo de inventario"
            className={`rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs sm:p-5 lg:col-span-7 ${
              flashKey > 0 ? 'animate-save-flash' : ''
            }`}
          >
            {editingId && (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                <span>Editando registro de inventario</span>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="underline hover:text-amber-800"
                >
                  Cancelar
                </button>
              </div>
            )}

            {/* Toggle prominente: Modo Rápido / Ráfaga */}
            <div className="mb-3.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Zap
                      className={`h-4 w-4 shrink-0 ${
                        burstMode ? 'text-[#146C43]' : 'text-stone-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-bold text-stone-900">
                      Modo Rápido / Ráfaga
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-stone-600">
                    {burstMode && lockedLabel ? (
                      <span className="font-semibold text-[#146C43]">
                        Plantilla fija: {lockedLabel} (auto-guardado RFID/S/N/Manual)
                      </span>
                    ) : lockedLabel ? (
                      <span>Plantilla en memoria: {lockedLabel}</span>
                    ) : (
                      <span>Auto-guarda cada lectura con etapa fija</span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={burstMode}
                  onClick={handleToggleBurstMode}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    burstMode
                      ? 'border-[#146C43] bg-[#146C43] text-white'
                      : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
                  }`}
                >
                  {burstMode ? (
                    <>
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ráfaga ACTIVA</span>
                    </>
                  ) : (
                    <>
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Activar Ráfaga</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Alerta de Duplicado */}
            {duplicateAlert && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950"
              >
                <div className="flex items-start gap-2 font-bold">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                  <div>
                    <p>
                      ID Duplicado:{' '}
                      {formatAnimalIdUI(duplicateAlert.idType, duplicateAlert.idValue)} ya
                      registrado en este inventario.
                    </p>
                    <p className="mt-0.5 font-medium text-red-800">
                      Registro previo:{' '}
                      {getStageLabel(
                        session.species,
                        duplicateAlert.existingAnimal.sex,
                        duplicateAlert.existingAnimal.stageIndex
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleClearId}
                    className="min-h-[40px] rounded-lg border border-red-300 bg-white px-3 py-1.5 font-bold text-red-800"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const dupType = duplicateAlert.idType;
                      const dupVal = duplicateAlert.idValue;
                      setDuplicateAlert(null);
                      if (
                        burstMode &&
                        !editingId &&
                        lockedSex !== null &&
                        lockedStageIndex !== null
                      ) {
                        commitInventorySave({
                          saveIdType: dupType,
                          saveIdValue: dupVal,
                          saveSex: lockedSex,
                          saveStageIndex: lockedStageIndex,
                          saveNote: '',
                        });
                      }
                    }}
                    className="min-h-[40px] rounded-lg bg-red-700 px-3 py-1.5 font-bold text-white"
                  >
                    Omitir y continuar
                  </button>
                </div>
              </div>
            )}

            {/* 1. IDENTIFICACIÓN */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  1. Identificación
                </span>
                {lastSavedLabel && (
                  <span className="truncate text-xs font-semibold text-[#146C43]">
                    {lastSavedLabel}
                  </span>
                )}
              </div>

              {idType !== null ? (
                <div className="flex min-h-[48px] items-center justify-between rounded-xl border-2 border-stone-900 bg-stone-50 px-3.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                    <span className="font-mono-tabular text-lg font-bold text-stone-900">
                      {formatAnimalIdUI(idType, idValue)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearId}
                    aria-label="Limpiar identificación"
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-white text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2">
                    <div className="relative col-span-6">
                      <Radio
                        className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[#146C43]"
                        aria-hidden="true"
                      />
                      <input
                        ref={rfidInputRef}
                        type="text"
                        inputMode="none"
                        aria-label="Lectura por bastón RFID Bluetooth"
                        value={rfidBuffer}
                        onChange={(e) => handleRfidInputChange(e.target.value)}
                        onKeyDown={handleRfidInputKeyDown}
                        placeholder="Bastón RFID..."
                        autoComplete="off"
                        className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 py-2 pr-2 pl-8 text-sm font-semibold text-stone-900 placeholder:text-stone-500 focus:border-[#146C43] focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setManualOpen((v) => !v);
                        window.setTimeout(() => manualInputRef.current?.focus(), 40);
                      }}
                      className="col-span-3 flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white px-2 text-xs font-bold text-stone-800 hover:bg-stone-50 active:scale-[0.98]"
                    >
                      <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Manual</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAssignSN}
                      className="col-span-3 flex min-h-[48px] items-center justify-center rounded-xl border border-stone-800 bg-stone-900 px-2 text-xs font-bold text-white hover:bg-stone-800 active:scale-[0.98]"
                    >
                      S/N
                    </button>
                  </div>

                  {manualOpen && (
                    <form onSubmit={handleConfirmManualId} className="flex gap-2">
                      <input
                        ref={manualInputRef}
                        type="tel"
                        inputMode="numeric"
                        aria-label="Número de arete o lomo manual"
                        value={manualValue}
                        onChange={(e) => setManualValue(e.target.value)}
                        placeholder="Número de arete o lomo..."
                        className="font-mono-tabular min-h-[46px] flex-1 rounded-xl border border-stone-300 bg-white px-3 text-base font-semibold text-stone-900 focus:border-[#146C43] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[46px] rounded-xl bg-[#146C43] px-4 text-sm font-bold text-white"
                      >
                        OK
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* 2. PRIMERO (ARRIBA) — SELECTOR TÁCTIL DE SEXO */}
            <div className="mt-3.5 space-y-2 border-t border-stone-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  2. Sexo
                </span>
                {selectedSex && (
                  <span className="text-xs font-bold text-[#146C43]">
                    {selectedSex === 'hembra' ? 'Hembra' : 'Macho'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectSex('hembra')}
                  aria-pressed={selectedSex === 'hembra'}
                  className={`flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 text-base font-extrabold transition active:scale-[0.98] ${
                    selectedSex === 'hembra'
                      ? 'border-[#146C43] bg-[#146C43] text-white shadow-xs'
                      : 'border-emerald-700/30 bg-emerald-50/50 text-emerald-950 hover:bg-emerald-100/70'
                  }`}
                >
                  {selectedSex === 'hembra' && (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Hembra</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSex('macho')}
                  aria-pressed={selectedSex === 'macho'}
                  className={`flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 text-base font-extrabold transition active:scale-[0.98] ${
                    selectedSex === 'macho'
                      ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                      : 'border-stone-300 bg-stone-50 text-stone-900 hover:bg-stone-100'
                  }`}
                >
                  {selectedSex === 'macho' && (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Macho</span>
                </button>
              </div>
            </div>

            {/* 3. SEGUNDO (DEBAJO) — ETAPA ETARIA (MAPEO ESPEJO 1 A 1) */}
            <div className="mt-3.5 space-y-2 border-t border-stone-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  3. Etapa Etaria ({session.species === 'bufalino' ? 'Bufalino' : 'Bovino'})
                </span>
                {activeStageLabel && (
                  <span className="text-xs font-bold text-[#146C43]">
                    {activeStageLabel}
                  </span>
                )}
              </div>

              {selectedSex === null ? (
                <div className="flex min-h-[124px] items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-4 text-center text-xs font-medium text-stone-500">
                  Elige Hembra o Macho arriba para desplegar las 4 etapas etarias
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {stageOptions.map((opt) => {
                    const selected = selectedStageIndex === opt.stageIndex;
                    return (
                      <button
                        key={`${selectedSex}-${opt.stageIndex}`}
                        type="button"
                        onClick={() => handleSelectStage(opt.stageIndex)}
                        aria-pressed={selected}
                        className={`flex min-h-[56px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-center text-sm font-bold transition active:scale-[0.98] ${
                          selected
                            ? selectedSex === 'hembra'
                              ? 'border-[#146C43] bg-[#146C43] text-white shadow-xs'
                              : 'border-stone-900 bg-stone-900 text-white shadow-xs'
                            : 'border-stone-200 bg-stone-50 text-stone-900 hover:bg-stone-100'
                        }`}
                      >
                        {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. OBSERVACIONES + GUARDADO MANUAL (Oculto cuando Ráfaga está activa sin edición) */}
            {showObservationsAndManualSave && (
              <div className="mt-3.5 space-y-2.5 border-t border-stone-100 pt-3">
                <div>
                  <label
                    htmlFor="inventory-note"
                    className="mb-1 block text-xs font-bold tracking-wide text-stone-600 uppercase"
                  >
                    Observaciones (Opcional)
                  </label>
                  <input
                    ref={noteInputRef}
                    id="inventory-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ej. Novedad puntual o detalle del animal..."
                    className="min-h-[46px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleManualSaveClick}
                  className={`flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition active:scale-[0.99] ${
                    isManualFormReady
                      ? 'bg-[#146C43] text-white hover:bg-[#115937]'
                      : 'bg-stone-900 text-white hover:bg-stone-800'
                  }`}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{editingId ? 'Actualizar Animal' : 'Guardar Animal'}</span>
                </button>
              </div>
            )}

            {validationMessage && (
              <p role="alert" className="mt-2.5 text-xs font-semibold text-red-600">
                {validationMessage}
              </p>
            )}
          </section>

          {/* LISTADO DE ANIMALES CONTADOS (Más recientes arriba) */}
          <section
            aria-label="Animales registrados en inventario"
            className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-5"
          >
            <div className="border-b border-stone-100 pb-3">
              <h2 className="font-display text-base font-bold text-stone-900">
                Registros de Inventario ({animals.length})
              </h2>
              <p className="text-xs text-stone-500">
                Más recientes arriba · Guardado aislado en este dispositivo
              </p>
            </div>

            {animals.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500">
                Aún no se han contado animales en este inventario.
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {[...animals].reverse().map((animal, idx) => {
                  const rowNum = animals.length - idx;
                  const stageLabel = getStageLabel(
                    session.species,
                    animal.sex,
                    animal.stageIndex
                  );
                  const idLabel = formatAnimalIdUI(animal.idType, animal.idValue);
                  return (
                    <li
                      key={animal.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs font-bold text-stone-400">
                            #{rowNum}
                          </span>
                          <span className="font-mono-tabular text-sm font-bold text-stone-900">
                            {idLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-medium text-stone-700">
                          <span className="font-bold text-[#146C43]">{stageLabel}</span>
                          {animal.note ? ` · ${animal.note}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(animal)}
                          aria-label={`Editar ${idLabel}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAnimal(animal.id)}
                          aria-label={`Eliminar ${idLabel}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </main>

      {/* Modal de confirmación exclusivo para reiniciar Inventario */}
      {resetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-inventory-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
                  <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3
                    id="reset-inventory-title"
                    className="text-lg font-bold text-stone-900"
                  >
                    ¿Reiniciar Inventario?
                  </h3>
                  <p className="text-xs font-medium text-stone-500">
                    <span className="font-mono-tabular">{animals.length}</span> registros de
                    inventario
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                aria-label="Cerrar confirmación"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-stone-700">
              Se eliminarán únicamente los{' '}
              <strong className="font-mono-tabular">{animals.length}</strong> animales y
              ajustes del módulo de <strong>Inventario</strong>. Los datos de Palpación
              Reproductiva permanecerán intactos.
            </p>

            <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetInventory();
                  setEditingId(null);
                  setIdType(null);
                  setIdValue('');
                  setSelectedSex(null);
                  setSelectedStageIndex(null);
                  setNote('');
                  setDuplicateAlert(null);
                  setValidationMessage('');
                  setLastSavedLabel('');
                  setGeneratedPdf(null);
                  setResetModalOpen(false);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Sí, reiniciar inventario
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
