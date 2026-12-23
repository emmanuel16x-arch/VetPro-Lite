import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Edit3,
  FileCheck2,
  Hash,
  Lock,
  Radio,
  RotateCcw,
  Scale,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { IdType, SessionInfo } from '../types/vet';
import type { WeightRecord, WeightSessionState, WeightSex } from '../types/weight';
import {
  playDuplicateAlertBeep,
  playRfidBeep,
  playSaveSuccessBeep,
} from '../utils/soundEngine';
import { extractRfidLast6, formatAnimalIdUI } from '../utils/vetLogic';
import {
  calculateWeightStatistics,
  findDuplicateWeightRecord,
  formatWeightRecordIdUI,
  getNextWeightSnNumber,
  parseWeightKgInput,
} from '../utils/weightLogic';
import { ConfirmDeleteAnimalModal } from './ConfirmDeleteAnimalModal';
import { ResetWeightModal } from './ResetWeightModal';

interface WeightScreenProps {
  session: SessionInfo;
  weightState: WeightSessionState;
  onOpenActivitySelector: () => void;
  onGoToReport: () => void;
  onToggleSound: () => void;
  onSetFixedMode: (enabled: boolean, lockSex?: WeightSex) => void;
  onSaveRecord: (
    record: Omit<WeightRecord, 'id' | 'timestamp'>,
    existingId?: string
  ) => void;
  onDeleteRecord: (id: string) => void;
  onResetWeight: () => void;
}

interface DuplicateWeightAlert {
  idType: IdType;
  idValue: string;
  existingRecord: WeightRecord;
}

export const WeightScreen: React.FC<WeightScreenProps> = ({
  session,
  weightState,
  onOpenActivitySelector,
  onGoToReport,
  onToggleSound,
  onSetFixedMode,
  onSaveRecord,
  onDeleteRecord,
  onResetWeight,
}) => {
  const { records, settings } = weightState;
  const { soundEnabled, fixedMode, lockedSex } = settings;

  const stats = useMemo(() => calculateWeightStatistics(records), [records]);

  const [idType, setIdType] = useState<IdType | null>(null);
  const [idValue, setIdValue] = useState('');
  const [selectedSex, setSelectedSex] = useState<WeightSex | null>(() =>
    fixedMode ? lockedSex : null
  );
  const [weightInput, setWeightInput] = useState('');
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [rfidBuffer, setRfidBuffer] = useState('');

  const rfidInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const weightInputRef = useRef<HTMLInputElement | null>(null);
  const notesInputRef = useRef<HTMLInputElement | null>(null);
  const windowScanBufferRef = useRef('');
  const windowScanTimerRef = useRef<number | null>(null);
  const rfidIdleTimerRef = useRef<number | null>(null);

  const [duplicateAlert, setDuplicateAlert] = useState<DuplicateWeightAlert | null>(null);
  const [validationMessage, setValidationMessage] = useState('');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [flashKey, setFlashKey] = useState(0);

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<WeightRecord | null>(
    null
  );

  const focusRfidFieldSafely = useCallback(() => {
    if (rfidInputRef.current && !manualOpen) {
      rfidInputRef.current.focus({ preventScroll: true });
    }
  }, [manualOpen]);

  const focusWeightFieldSafely = useCallback(() => {
    window.setTimeout(() => {
      if (weightInputRef.current) {
        weightInputRef.current.focus({ preventScroll: true });
        weightInputRef.current.select();
      }
    }, 35);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      focusRfidFieldSafely();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusRfidFieldSafely]);

  const commitWeightSave = useCallback(
    (params: {
      saveIdType: IdType;
      saveIdValue: string;
      saveSex: WeightSex;
      saveWeightKg: number;
      saveNotes: string;
      targetEditingId?: string | null;
    }) => {
      const payload: Omit<WeightRecord, 'id' | 'timestamp'> = {
        chipId: params.saveIdValue.trim(),
        isManual: params.saveIdType === 'manual',
        isNoId: params.saveIdType === 'sn',
        sex: params.saveSex,
        weightKg: params.saveWeightKg,
        notes: params.saveNotes.trim(),
      };

      onSaveRecord(payload, params.targetEditingId ?? undefined);
      playSaveSuccessBeep(soundEnabled);

      const idLabel = formatAnimalIdUI(params.saveIdType, payload.chipId);
      setLastSavedLabel(
        params.targetEditingId
          ? `Actualizado: ${idLabel} · ${payload.weightKg.toFixed(1)} kg`
          : `Guardado: ${idLabel} · ${payload.weightKg.toFixed(1)} kg`
      );
      setFlashKey((k) => k + 1);
      setValidationMessage('');
      setDuplicateAlert(null);
      setIdType(null);
      setIdValue('');
      setWeightInput('');
      setNotes('');
      setRfidBuffer('');
      setManualOpen(false);
      setManualValue('');

      if (params.targetEditingId) {
        setEditingId(null);
      }

      if (fixedMode && lockedSex !== null) {
        setSelectedSex(lockedSex);
      } else {
        setSelectedSex(null);
      }

      window.setTimeout(() => {
        focusRfidFieldSafely();
      }, 40);
    },
    [fixedMode, focusRfidFieldSafely, lockedSex, onSaveRecord, soundEnabled]
  );

  const handleResolvedIdentifier = useCallback(
    (nextIdType: IdType, nextIdValue: string, bypassDuplicateCheck = false) => {
      const existing = bypassDuplicateCheck
        ? undefined
        : findDuplicateWeightRecord(records, nextIdType, nextIdValue, editingId);

      if (existing) {
        playDuplicateAlertBeep(soundEnabled);
        setDuplicateAlert({
          idType: nextIdType,
          idValue: nextIdValue,
          existingRecord: existing,
        });
        setIdType(nextIdType);
        setIdValue(nextIdValue);
        return;
      }

      playRfidBeep(soundEnabled);
      setDuplicateAlert(null);
      setValidationMessage('');
      setIdType(nextIdType);
      setIdValue(nextIdValue);
      focusWeightFieldSafely();
    },
    [editingId, focusWeightFieldSafely, records, soundEnabled]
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

  // Listener global HID para bastón RFID Bluetooth
  useEffect(() => {
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl === manualInputRef.current ||
        activeEl === weightInputRef.current ||
        activeEl === notesInputRef.current ||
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
    const nextSn = String(getNextWeightSnNumber(records));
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

  const handleSelectSex = (sex: WeightSex) => {
    if (fixedMode && !editingId) return;
    setValidationMessage('');
    setSelectedSex(sex);
  };

  const handleToggleFixedMode = () => {
    if (editingId) {
      setValidationMessage(
        'Finaliza o cancela la edición actual antes de cambiar el Modo Fijo.'
      );
      return;
    }

    if (!fixedMode) {
      const targetSex = lockedSex ?? selectedSex;
      if (!targetSex) {
        setValidationMessage(
          'Selecciona primero Hembra o Macho para fijar el sexo del lote.'
        );
        return;
      }
      setSelectedSex(targetSex);
      setNotes('');
      setValidationMessage('');
      onSetFixedMode(true, targetSex);
      window.setTimeout(() => {
        if (idType !== null) {
          focusWeightFieldSafely();
        } else {
          focusRfidFieldSafely();
        }
      }, 40);
    } else {
      setValidationMessage('');
      onSetFixedMode(false);
    }
  };

  const handleSaveSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsedWeight = parseWeightKgInput(weightInput);

    if (!idType || !idValue.trim()) {
      setValidationMessage('Ingresa primero la identificación del animal (RFID, Manual o S/N).');
      focusRfidFieldSafely();
      return;
    }

    const activeSex = fixedMode && !editingId ? lockedSex ?? selectedSex : selectedSex;
    if (!activeSex) {
      setValidationMessage('Selecciona el sexo (Hembra o Macho) antes de guardar.');
      return;
    }

    if (parsedWeight === null) {
      setValidationMessage('Ingresa un peso válido en kilogramos (ej. 385 o 385.5).');
      focusWeightFieldSafely();
      return;
    }

    commitWeightSave({
      saveIdType: idType,
      saveIdValue: idValue,
      saveSex: activeSex,
      saveWeightKg: parsedWeight,
      saveNotes: fixedMode && !editingId ? '' : notes,
      targetEditingId: editingId,
    });
  };

  const handleStartEdit = (rec: WeightRecord) => {
    setEditingId(rec.id);
    setIdType(rec.isNoId ? 'sn' : rec.isManual ? 'manual' : 'chip');
    setIdValue(rec.chipId);
    setSelectedSex(rec.sex);
    setWeightInput(String(rec.weightKg));
    setNotes(rec.notes ?? '');
    setDuplicateAlert(null);
    setValidationMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    focusWeightFieldSafely();
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setIdType(null);
    setIdValue('');
    setWeightInput('');
    setNotes('');
    setDuplicateAlert(null);
    setValidationMessage('');
    setSelectedSex(fixedMode && lockedSex ? lockedSex : null);
  };

  const isSexLocked = fixedMode && !editingId;
  const showNotesInput = !fixedMode || editingId !== null;
  const activeSexForForm = isSexLocked ? lockedSex ?? selectedSex : selectedSex;
  const isWeightReady =
    idType !== null &&
    idValue.trim().length > 0 &&
    activeSexForForm !== null &&
    parseWeightKgInput(weightInput) !== null;

  const femaleSummary = stats.resumenPorSexo.find((s) => s.sex === 'Hembra');
  const maleSummary = stats.resumenPorSexo.find((s) => s.sex === 'Macho');

  return (
    <div className="min-h-screen bg-[#F6F7F4] pb-12 text-[#111815]">
      {/* Barra superior fija unificada */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-3 py-1.5 sm:px-6 sm:py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={onOpenActivitySelector}
                aria-label="Volver a Actividades"
                title="Volver a Actividades"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                  · Pesaje ({session.species === 'bufalino' ? 'Bufalino' : 'Bovino'})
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
                className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border px-2 py-1 text-xs font-semibold transition ${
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
                aria-label="Reiniciar pesaje"
                title="Reiniciar pesaje"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>

              <button
                type="button"
                onClick={onGoToReport}
                aria-label="Finalizar Pesaje e Ir a Cierre"
                title="Finalizar Pesaje e Ir a Cierre"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#146C43] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#115937] whitespace-nowrap shrink-0"
              >
                <FileCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Ir a Cierre →</span>
                <span className="sm:hidden">Cierre →</span>
              </button>
            </div>
          </div>

          {/* Resumen en vivo compacto */}
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-stone-100 pt-1.5">
            <div className="font-mono-tabular flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-base font-extrabold text-stone-950 sm:text-lg">
                Cabezas: {stats.totalCabezas}
              </span>
              <span className="text-xs font-bold text-stone-700 sm:text-sm">
                Total: {stats.pesoTotalKg.toFixed(1)} kg
              </span>
              <span className="text-xs font-bold text-[#146C43] sm:text-sm">
                Prom: {stats.pesoPromedioKg.toFixed(1)} kg
              </span>
            </div>
            <div className="font-mono-tabular flex items-center gap-3 text-xs font-bold">
              <span className="text-[#146C43]">H: {femaleSummary?.count ?? 0}</span>
              <span className="text-slate-800">M: {maleSummary?.count ?? 0}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 pt-2.5 sm:px-6 sm:pt-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* PANEL DE CAPTURA DE PESAJE CORPORAL */}
          <section
            key={flashKey}
            aria-label="Panel de pesaje corporal en corral"
            className={`rounded-2xl border border-stone-200 bg-white p-3 shadow-xs sm:p-5 lg:col-span-7 ${
              flashKey > 0 ? 'animate-save-flash' : ''
            }`}
          >
            {editingId && (
              <div className="mb-2.5 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                <span>Editando pesaje</span>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="underline hover:text-amber-800"
                >
                  Cancelar
                </button>
              </div>
            )}

            {/* Toggle compacto Modo Fijo / Automático */}
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2 sm:mb-3.5 sm:p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Zap
                    className={`h-4 w-4 shrink-0 ${
                      fixedMode ? 'text-[#146C43]' : 'text-stone-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-bold text-stone-900 sm:text-sm">
                    Modo Fijo / Automático
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-stone-600 sm:text-xs">
                  {fixedMode && lockedSex ? (
                    <span className="font-semibold text-[#146C43]">
                      Sexo fijado: {lockedSex}
                    </span>
                  ) : lockedSex ? (
                    <span>Sexo en memoria: {lockedSex}</span>
                  ) : (
                    <span>Fija el sexo del lote para pesaje continuo</span>
                  )}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={fixedMode}
                onClick={handleToggleFixedMode}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition active:scale-[0.98] whitespace-nowrap shrink-0 sm:min-h-[44px] ${
                  fixedMode
                    ? 'border-[#146C43] bg-[#146C43] text-white'
                    : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
                }`}
              >
                {fixedMode ? (
                  <>
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Modo Fijo ACTIVO</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Activar Modo Fijo</span>
                  </>
                )}
              </button>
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
                      fue pesado en esta jornada.
                    </p>
                    <p className="mt-0.5 font-medium text-red-800">
                      Registro previo: {duplicateAlert.existingRecord.sex} ·{' '}
                      {duplicateAlert.existingRecord.weightKg.toFixed(1)} kg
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
                      setDuplicateAlert(null);
                      focusWeightFieldSafely();
                    }}
                    className="min-h-[40px] rounded-lg bg-red-700 px-3 py-1.5 font-bold text-white"
                  >
                    Continuar de todos modos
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

            {/* 2. SEXO */}
            <div className="mt-2.5 space-y-1.5 border-t border-stone-100 pt-2.5 sm:mt-3.5 sm:space-y-2 sm:pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  2. Sexo {isSexLocked ? '(Fijado)' : ''}
                </span>
                {activeSexForForm && (
                  <span className="text-xs font-bold text-[#146C43]">
                    {activeSexForForm}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isSexLocked}
                  onClick={() => handleSelectSex('Hembra')}
                  aria-pressed={activeSexForForm === 'Hembra'}
                  className={`flex min-h-[48px] sm:min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 text-base font-extrabold transition active:scale-[0.98] disabled:cursor-not-allowed ${
                    activeSexForForm === 'Hembra'
                      ? 'border-[#146C43] bg-[#146C43] text-white shadow-xs'
                      : isSexLocked
                        ? 'border-stone-200 bg-stone-100 text-stone-400 opacity-60'
                        : 'border-emerald-700/30 bg-emerald-50/50 text-emerald-950 hover:bg-emerald-100/70'
                  }`}
                >
                  {activeSexForForm === 'Hembra' && (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Hembra</span>
                </button>

                <button
                  type="button"
                  disabled={isSexLocked}
                  onClick={() => handleSelectSex('Macho')}
                  aria-pressed={activeSexForForm === 'Macho'}
                  className={`flex min-h-[48px] sm:min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 text-base font-extrabold transition active:scale-[0.98] disabled:cursor-not-allowed ${
                    activeSexForForm === 'Macho'
                      ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                      : isSexLocked
                        ? 'border-stone-200 bg-stone-100 text-stone-400 opacity-60'
                        : 'border-stone-300 bg-stone-50 text-stone-900 hover:bg-stone-100'
                  }`}
                >
                  {activeSexForForm === 'Macho' && (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Macho</span>
                </button>
              </div>
            </div>

            {/* 3. PESO CORPORAL (KG) + GUARDAR (arriba) + OBSERVACIÓN OPCIONAL (debajo) */}
            <form
              onSubmit={handleSaveSubmit}
              className="mt-2.5 space-y-2.5 border-t border-stone-100 pt-2.5 sm:mt-3.5 sm:space-y-3 sm:pt-3"
              noValidate
            >
              <div>
                <label
                  htmlFor="weight-kg-input"
                  className="mb-1.5 flex items-center justify-between text-xs font-bold tracking-wide text-stone-600 uppercase"
                >
                  <span>3. Peso Corporal (kg)</span>
                  <span className="font-normal text-stone-500 normal-case">
                    Enter para guardar
                  </span>
                </label>
                <div className="relative">
                  <Scale
                    className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#146C43]"
                    aria-hidden="true"
                  />
                  <input
                    ref={weightInputRef}
                    id="weight-kg-input"
                    type="text"
                    inputMode="decimal"
                    value={weightInput}
                    onChange={(e) => {
                      setWeightInput(e.target.value);
                      if (validationMessage) setValidationMessage('');
                    }}
                    placeholder="Ej. 385.5"
                    className="font-mono-tabular min-h-[56px] sm:min-h-[60px] w-full rounded-xl border-2 border-stone-300 bg-white py-2 pr-14 pl-11 text-2xl font-extrabold text-stone-950 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                  <span className="font-mono-tabular pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-base font-bold text-stone-500">
                    kg
                  </span>
                </div>
              </div>

              <button
                type="submit"
                className={`flex min-h-[50px] sm:min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-bold transition active:scale-[0.99] ${
                  isWeightReady
                    ? 'bg-[#146C43] text-white hover:bg-[#115937]'
                    : 'bg-stone-900 text-white hover:bg-stone-800'
                }`}
              >
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{editingId ? 'Actualizar Pesaje' : 'Guardar Pesaje'}</span>
              </button>

              {showNotesInput && (
                <div>
                  <label
                    htmlFor="weight-note-input"
                    className="mb-1 block text-xs font-bold tracking-wide text-stone-600 uppercase"
                  >
                    Observación (Opcional)
                  </label>
                  <input
                    ref={notesInputRef}
                    id="weight-note-input"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Destete, novillo de ceba, lesión..."
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none"
                  />
                </div>
              )}
            </form>

            {validationMessage && (
              <p role="alert" className="mt-2.5 text-xs font-semibold text-red-600">
                {validationMessage}
              </p>
            )}
          </section>

          {/* LISTADO DE REGISTROS RECIENTES */}
          <section
            aria-label="Registros recientes de pesaje corporal"
            className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-5"
          >
            <div className="border-b border-stone-100 pb-3">
              <h2 className="font-display text-base font-bold text-stone-900">
                Animales Pesados ({records.length})
              </h2>
              <p className="text-xs text-stone-500">
                Más recientes arriba · Guardado aislado en este dispositivo
              </p>
            </div>

            {records.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500">
                Aún no se han pesado animales en esta jornada.
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {[...records].reverse().map((rec, idx) => {
                  const rowNum = records.length - idx;
                  const idLabel = formatWeightRecordIdUI(rec);
                  return (
                    <li
                      key={rec.id}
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
                          <span
                            className={`text-xs font-bold ${
                              rec.sex === 'Hembra' ? 'text-[#146C43]' : 'text-slate-700'
                            }`}
                          >
                            {rec.sex}
                          </span>
                        </div>
                        <p className="font-mono-tabular mt-0.5 text-xs font-bold text-stone-800">
                          {rec.weightKg.toFixed(1)} kg
                          {rec.notes ? (
                            <span className="font-sans font-normal text-stone-600">
                              {' '}
                              · {rec.notes}
                            </span>
                          ) : (
                            ''
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(rec)}
                          aria-label={`Editar ${idLabel}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRecord(rec)}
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

      <ResetWeightModal
        isOpen={resetModalOpen}
        recordCount={records.length}
        onClose={() => setResetModalOpen(false)}
        onConfirmReset={() => {
          onResetWeight();
          setEditingId(null);
          setIdType(null);
          setIdValue('');
          setSelectedSex(null);
          setWeightInput('');
          setNotes('');
          setDuplicateAlert(null);
          setValidationMessage('');
          setLastSavedLabel('');
          setResetModalOpen(false);
        }}
      />

      <ConfirmDeleteAnimalModal
        isOpen={pendingDeleteRecord !== null}
        moduleLabel="Jornada de Pesaje Corporal"
        animalIdLabel={
          pendingDeleteRecord ? formatWeightRecordIdUI(pendingDeleteRecord) : ''
        }
        animalSummary={
          pendingDeleteRecord
            ? `${pendingDeleteRecord.sex} · ${pendingDeleteRecord.weightKg.toFixed(1)} kg${
                pendingDeleteRecord.notes ? ` · ${pendingDeleteRecord.notes}` : ''
              }`
            : ''
        }
        onCancel={() => setPendingDeleteRecord(null)}
        onConfirm={() => {
          if (pendingDeleteRecord) {
            onDeleteRecord(pendingDeleteRecord.id);
            if (editingId === pendingDeleteRecord.id) {
              handleCancelEdit();
            }
          }
          setPendingDeleteRecord(null);
        }}
      />
    </div>
  );
};
