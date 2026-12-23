import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Edit3,
  FileCheck2,
  Hash,
  Radio,
  RotateCcw,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  AnimalRecord,
  CaptureDraft,
  EmptyStructure,
  IdType,
  OvarySide,
  SessionInfo,
} from '../types/vet';
import {
  playDuplicateAlertBeep,
  playRfidBeep,
  playSaveSuccessBeep,
} from '../utils/soundEngine';
import {
  CC_DECIMALS,
  CC_INTEGERS,
  CORRAL_STRUCTURES,
  GESTATION_DAYS,
  calculateFPP,
  computeCCValue,
  createEmptyDraft,
  extractRfidLast6,
  findDuplicateAnimal,
  formatAnimalIdUI,
  formatDateDisplay,
  getGestationMonthsOptions,
  getNextSnNumber,
  hasUnsavedClinicalProgress,
  isCaptureComplete,
} from '../utils/vetLogic';
import { ConfirmDeleteAnimalModal } from './ConfirmDeleteAnimalModal';

interface CorralModeScreenProps {
  session: SessionInfo;
  animals: AnimalRecord[];
  soundEnabled: boolean;
  autoAdvance: boolean;
  onToggleSound: () => void;
  onToggleAutoAdvance: () => void;
  onSaveAnimal: (record: Omit<AnimalRecord, 'id' | 'createdAt'>, existingId?: string) => void;
  onDeleteAnimal: (id: string) => void;
  onGoToReport: () => void;
  onEditSessionSetup: () => void;
  onOpenActivitySelector?: () => void;
  onRequestResetSession: () => void;
}

interface DuplicateAlertState {
  idType: IdType;
  idValue: string;
  existingAnimal: AnimalRecord;
}

interface AccidentalScanAlertState {
  newChipDigits: string;
}

export const CorralModeScreen: React.FC<CorralModeScreenProps> = ({
  session,
  animals,
  soundEnabled,
  autoAdvance,
  onToggleSound,
  onToggleAutoAdvance,
  onSaveAnimal,
  onDeleteAnimal,
  onGoToReport,
  onEditSessionSetup,
  onOpenActivitySelector,
  onRequestResetSession,
}) => {
  const [draft, setDraft] = useState<CaptureDraft>(createEmptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Manual ID entry modal/inline state
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');

  // HID RFID input state
  const [rfidBuffer, setRfidBuffer] = useState('');
  const rfidInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const noteInputRef = useRef<HTMLInputElement | null>(null);
  const windowScanBufferRef = useRef<string>('');
  const windowScanTimerRef = useRef<number | null>(null);
  const rfidIdleTimerRef = useRef<number | null>(null);

  // Safety alerts & feedback
  const [duplicateAlert, setDuplicateAlert] = useState<DuplicateAlertState | null>(null);
  const [accidentalScanAlert, setAccidentalScanAlert] =
    useState<AccidentalScanAlertState | null>(null);
  const [validationMessage, setValidationMessage] = useState('');
  const [flashKey, setFlashKey] = useState(0);
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [pendingDeleteAnimal, setPendingDeleteAnimal] = useState<AnimalRecord | null>(
    null
  );
  const autoSaveTriggeredRef = useRef(false);

  const pregnantCount = animals.filter((a) => a.status === 'prenada').length;
  const emptyCount = animals.filter((a) => a.status === 'vacia').length;
  const latestSavedAnimal = animals.length > 0 ? animals[animals.length - 1] : null;
  const monthsOptions = getGestationMonthsOptions(session.species);

  const computedFpp =
    draft.status === 'prenada' && draft.gestationMonths !== null
      ? calculateFPP(session.date, session.species, draft.gestationMonths)
      : '';

  const ccValue = computeCCValue(draft.ccInt, draft.ccDec);

  const focusRfidFieldSafely = useCallback(() => {
    if (rfidInputRef.current && !manualOpen) {
      rfidInputRef.current.focus({ preventScroll: true });
    }
  }, [manualOpen]);

  const commitSave = useCallback(
    (targetDraft: CaptureDraft) => {
      if (!isCaptureComplete(targetDraft) || !targetDraft.idType) {
        setValidationMessage(
          'Completa ID, Diagnóstico completo y Condición Corporal (entero + decimal).'
        );
        return;
      }
      const cc = computeCCValue(targetDraft.ccInt, targetDraft.ccDec);
      if (cc === null) return;

      const fpp =
        targetDraft.status === 'prenada' && targetDraft.gestationMonths !== null
          ? calculateFPP(session.date, session.species, targetDraft.gestationMonths)
          : undefined;

      const payload: Omit<AnimalRecord, 'id' | 'createdAt'> = {
        idType: targetDraft.idType,
        idValue: targetDraft.idValue.trim(),
        status: targetDraft.status!,
        gestationMonths:
          targetDraft.status === 'prenada' ? targetDraft.gestationMonths! : undefined,
        fpp,
        structure: targetDraft.status === 'vacia' ? targetDraft.structure! : undefined,
        ovary: targetDraft.status === 'vacia' ? targetDraft.ovary! : undefined,
        cc,
        note: targetDraft.note.trim(),
      };

      onSaveAnimal(payload, editingId ?? undefined);
      playSaveSuccessBeep(soundEnabled);

      const savedLabel = formatAnimalIdUI(payload.idType, payload.idValue);
      setLastSavedLabel(editingId ? `Actualizado: ${savedLabel}` : `Guardado: ${savedLabel}`);
      setFlashKey((prev) => prev + 1);
      setValidationMessage('');
      setDuplicateAlert(null);
      setAccidentalScanAlert(null);
      setEditingId(null);
      setDraft(createEmptyDraft());
      setRfidBuffer('');
      setManualOpen(false);
      setManualValue('');
      autoSaveTriggeredRef.current = false;

      window.setTimeout(() => {
        focusRfidFieldSafely();
      }, 40);
    },
    [editingId, focusRfidFieldSafely, onSaveAnimal, session.date, session.species, soundEnabled]
  );

  // Regla del Avance Automático: vigilar completitud de los 3 pilares
  useEffect(() => {
    if (!autoAdvance || editingId !== null) return;
    if (duplicateAlert || accidentalScanAlert) return;
    if (!isCaptureComplete(draft)) {
      autoSaveTriggeredRef.current = false;
      return;
    }
    if (autoSaveTriggeredRef.current) return;

    autoSaveTriggeredRef.current = true;
    const timer = window.setTimeout(() => {
      commitSave(draft);
    }, 110);

    return () => window.clearTimeout(timer);
  }, [
    accidentalScanAlert,
    autoAdvance,
    commitSave,
    draft,
    duplicateAlert,
    editingId,
  ]);

  const applyNewIdentifier = useCallback(
    (idType: IdType, idValue: string, bypassDuplicateCheck = false) => {
      const existing = bypassDuplicateCheck
        ? undefined
        : findDuplicateAnimal(animals, idType, idValue, editingId);

      if (existing) {
        playDuplicateAlertBeep(soundEnabled);
        setDuplicateAlert({ idType, idValue, existingAnimal: existing });
        setDraft((prev) => ({ ...prev, idType, idValue }));
        return;
      }

      setDuplicateAlert(null);
      playRfidBeep(soundEnabled);
      setValidationMessage('');
      setDraft((prev) => ({ ...prev, idType, idValue }));
    },
    [animals, editingId, soundEnabled]
  );

  const handleIncomingRfidScan = useCallback(
    (rawString: string) => {
      const last6 = extractRfidLast6(rawString);
      setRfidBuffer('');
      if (!last6) return;

      // Protección contra disparo accidental si ya hay progreso clínico en pantalla
      // y el chip leído es distinto al actual
      const isDifferentId = draft.idType !== 'chip' || draft.idValue !== last6;
      if (hasUnsavedClinicalProgress(draft) && isDifferentId && !editingId) {
        playDuplicateAlertBeep(soundEnabled);
        setAccidentalScanAlert({ newChipDigits: last6 });
        return;
      }

      applyNewIdentifier('chip', last6);
    },
    [applyNewIdentifier, draft, editingId, soundEnabled]
  );

  // Listener global de teclado HID para bastón Bluetooth cuando el foco no está en inputs de texto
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
    // Si el bastón no envía Enter, procesa tras 240ms al recibir >= 6 dígitos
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
    applyNewIdentifier('manual', cleaned);
  };

  const handleAssignSN = () => {
    const nextSn = getNextSnNumber(animals);
    setManualOpen(false);
    setManualValue('');
    applyNewIdentifier('sn', nextSn, true);
  };

  const handleClearId = () => {
    setDraft((prev) => ({ ...prev, idType: null, idValue: '' }));
    setDuplicateAlert(null);
    setRfidBuffer('');
    window.setTimeout(() => focusRfidFieldSafely(), 20);
  };

  const handleSelectStatus = (status: 'prenada' | 'vacia') => {
    setValidationMessage('');
    if (status === 'prenada') {
      setDraft((prev) => ({
        ...prev,
        status: 'prenada',
        structure: null,
        ovary: null,
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        status: 'vacia',
        gestationMonths: null,
      }));
    }
  };

  const handleStartEdit = (animal: AnimalRecord) => {
    const ccInt = Math.floor(animal.cc);
    const ccDec = Number((animal.cc - ccInt).toFixed(1));
    setEditingId(animal.id);
    setDuplicateAlert(null);
    setAccidentalScanAlert(null);
    setValidationMessage('');
    setDraft({
      idType: animal.idType,
      idValue: animal.idValue,
      status: animal.status,
      gestationMonths: animal.gestationMonths ?? null,
      structure: animal.structure ?? null,
      ovary: animal.ovary ?? null,
      ccInt: CC_INTEGERS.includes(ccInt as 2 | 3 | 4) ? ccInt : 3,
      ccDec: CC_DECIMALS.includes(ccDec as 0 | 0.2 | 0.4 | 0.6 | 0.8) ? ccDec : 0,
      note: animal.note,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setDraft(createEmptyDraft());
    setValidationMessage('');
    setDuplicateAlert(null);
  };

  const formatPreviousSummary = (animal: AnimalRecord): string => {
    if (animal.status === 'prenada') {
      return `Preñada ${animal.gestationMonths}m · CC ${animal.cc.toFixed(1)}`;
    }
    return `Vacía ${animal.structure} (${animal.ovary}) · CC ${animal.cc.toFixed(1)}`;
  };

  return (
    <div className="min-h-screen bg-[#F6F7F4] pb-10 text-[#111815]">
      {/* Header Fijo Unificado */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-3 py-1.5 sm:px-6 sm:py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {onOpenActivitySelector && (
                <button
                  type="button"
                  onClick={onOpenActivitySelector}
                  aria-label="Volver a Actividades"
                  title="Volver a Actividades"
                  className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-800 transition hover:bg-stone-100 whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Actividades</span>
                </button>
              )}

              <button
                type="button"
                onClick={onEditSessionSetup}
                className="min-w-0 truncate text-left hover:opacity-80"
                title="Editar datos de jornada"
              >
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
                  · Palpación ({session.species === 'bufalino' ? 'Bufalino' : 'Bovino'})
                </span>
              </button>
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
                onClick={onToggleAutoAdvance}
                aria-pressed={autoAdvance}
                aria-label="Avance Automático"
                title="Avance Automático"
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  autoAdvance
                    ? 'border-[#146C43] bg-[#146C43] text-white'
                    : 'border-stone-300 bg-white text-stone-700'
                }`}
              >
                <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Auto</span>
              </button>

              <button
                type="button"
                onClick={onRequestResetSession}
                aria-label="Reiniciar palpación"
                title="Reiniciar palpación"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>

              <button
                type="button"
                onClick={onGoToReport}
                aria-label="Finalizar Palpación e Ir a Cierre"
                title="Finalizar Palpación e Ir a Cierre"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#146C43] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#115937] whitespace-nowrap shrink-0"
              >
                <FileCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Ir a Cierre →</span>
                <span className="sm:hidden">Cierre →</span>
              </button>
            </div>
          </div>

          {/* Contadores en tiempo real */}
          <div className="font-mono-tabular mt-1 flex items-center justify-between border-t border-stone-100 pt-1 text-xs font-bold sm:justify-start sm:gap-6">
            <span className="text-stone-900">Total: {animals.length}</span>
            <span className="text-[#146C43]">Preñadas: {pregnantCount}</span>
            <span className="text-[#C2410C]">Vacías: {emptyCount}</span>
            {lastSavedLabel && (
              <span className="hidden truncate text-[11px] font-semibold text-emerald-700 sm:inline">
                · {lastSavedLabel}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 pt-2 sm:px-6 sm:pt-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* COLUMNA IZQUIERDA: CAPTURA DE PANTALLA ÚNICA (MODO CORRAL) */}
          <section
            key={flashKey}
            aria-label="Panel de captura en corral"
            className={`rounded-2xl border border-stone-200 bg-white p-2.5 shadow-xs sm:p-5 lg:col-span-7 ${
              flashKey > 0 ? 'animate-save-flash' : ''
            }`}
          >
            {editingId && (
              <div className="mb-2.5 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                <span>Editando registro existente</span>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="underline hover:text-amber-800"
                >
                  Cancelar
                </button>
              </div>
            )}

            {!editingId && latestSavedAnimal && (
              <div
                aria-label="Acciones rápidas del último registro"
                className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs"
              >
                <span className="font-mono-tabular min-w-0 truncate font-semibold text-emerald-950">
                  Último: {formatAnimalIdUI(latestSavedAnimal.idType, latestSavedAnimal.idValue)} ·{' '}
                  {latestSavedAnimal.status === 'prenada'
                    ? `${latestSavedAnimal.gestationMonths}m`
                    : `${latestSavedAnimal.structure}`}{' '}
                  · CC {latestSavedAnimal.cc.toFixed(1)}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStartEdit(latestSavedAnimal)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Corregir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = latestSavedAnimal;
                      onDeleteAnimal(target.id);
                      setDraft({
                        ...createEmptyDraft(),
                        idType: target.idType,
                        idValue: target.idValue,
                        note: target.note,
                      });
                      setLastSavedLabel(
                        `Deshecho: ${formatAnimalIdUI(target.idType, target.idValue)}`
                      );
                      setValidationMessage('');
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Deshacer</span>
                  </button>
                </div>
              </div>
            )}

            {/* Alerta de Disparo Accidental */}
            {accidentalScanAlert && (
              <div
                role="alertdialog"
                aria-label="Alerta de lectura RFID con datos sin guardar"
                className="mb-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2 font-bold">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Se detectó lectura RFID (Chip {accidentalScanAlert.newChipDigits}) mientras
                    tienes datos sin guardar.
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextChip = accidentalScanAlert.newChipDigits;
                      setAccidentalScanAlert(null);
                      const fresh = createEmptyDraft();
                      setDraft(fresh);
                      applyNewIdentifier('chip', nextChip);
                    }}
                    className="min-h-[40px] rounded-lg bg-amber-700 px-2.5 py-1.5 font-bold text-white"
                  >
                    Descartar actual y cargar nuevo
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccidentalScanAlert(null)}
                    className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-semibold text-amber-950"
                  >
                    Mantener actual (ignorar lectura)
                  </button>
                </div>
              </div>
            )}

            {/* Alerta de Duplicado */}
            {duplicateAlert && (
              <div
                role="alert"
                className="mb-2.5 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950"
              >
                <div className="flex items-start gap-2 font-bold">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                  <div>
                    <p>
                      ID Duplicado:{' '}
                      {formatAnimalIdUI(duplicateAlert.idType, duplicateAlert.idValue)} ya
                      existe en esta jornada.
                    </p>
                    <p className="mt-0.5 font-medium text-red-800">
                      Diagnóstico previo: {formatPreviousSummary(duplicateAlert.existingAnimal)}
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
                    onClick={() => setDuplicateAlert(null)}
                    className="min-h-[40px] rounded-lg bg-red-700 px-3 py-1.5 font-bold text-white"
                  >
                    Omitir y continuar
                  </button>
                </div>
              </div>
            )}

            {/* PILAR 1: IDENTIFICACIÓN DEL ANIMAL */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  1. Identificación
                </span>
                {lastSavedLabel && (
                  <span className="text-[11px] font-semibold text-[#146C43] sm:hidden">
                    {lastSavedLabel}
                  </span>
                )}
              </div>

              {draft.idType !== null ? (
                <div className="flex min-h-[48px] items-center justify-between rounded-xl border-2 border-stone-900 bg-stone-50 px-3.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                    <span className="font-mono-tabular text-lg font-bold text-stone-900">
                      {formatAnimalIdUI(draft.idType, draft.idValue)}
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
                    {/* Lector HID Bluetooth sin teclado virtual */}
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
                        className="font-mono-tabular min-h-[46px] w-full rounded-xl border border-stone-300 bg-stone-50 py-2 pr-2 pl-8 text-sm font-semibold text-stone-900 placeholder:text-stone-500 focus:border-[#146C43] focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    </div>

                    {/* Botón # Manual */}
                    <button
                      type="button"
                      onClick={() => {
                        setManualOpen((v) => !v);
                        window.setTimeout(() => manualInputRef.current?.focus(), 40);
                      }}
                      className="col-span-3 flex min-h-[46px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white px-2 text-xs font-bold text-stone-800 hover:bg-stone-50 active:scale-[0.98]"
                    >
                      <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Manual</span>
                    </button>

                    {/* Botón S/N */}
                    <button
                      type="button"
                      onClick={handleAssignSN}
                      className="col-span-3 flex min-h-[46px] items-center justify-center rounded-xl border border-stone-800 bg-stone-900 px-2 text-xs font-bold text-white hover:bg-stone-800 active:scale-[0.98]"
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
                        aria-label="Número de arete o hierro manual"
                        value={manualValue}
                        onChange={(e) => setManualValue(e.target.value)}
                        placeholder="Número de arete o hierro..."
                        className="font-mono-tabular min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-white px-3 text-base font-semibold text-stone-900 focus:border-[#146C43] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[44px] rounded-xl bg-[#146C43] px-4 text-sm font-bold text-white"
                      >
                        OK
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* PILAR 2: DIAGNÓSTICO REPRODUCTIVO */}
            <div className="mt-2 space-y-1.5 border-t border-stone-100 pt-2 sm:mt-3 sm:space-y-2 sm:pt-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  2. Diagnóstico Reproductivo
                </span>
                {computedFpp && (
                  <span className="font-mono-tabular text-xs font-bold text-[#146C43]">
                    FPP: {formatDateDisplay(computedFpp)} ({GESTATION_DAYS[session.species]}d)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectStatus('prenada')}
                  aria-pressed={draft.status === 'prenada'}
                  className={`flex min-h-[46px] sm:min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 text-base font-extrabold tracking-wide transition active:scale-[0.98] ${
                    draft.status === 'prenada'
                      ? 'border-[#146C43] bg-[#146C43] text-white shadow-xs'
                      : 'border-emerald-700/30 bg-emerald-50/60 text-emerald-950 hover:bg-emerald-100/70'
                  }`}
                >
                  {draft.status === 'prenada' && (
                    <Check className="h-5 w-5" aria-hidden="true" />
                  )}
                  <span>PREÑADA</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectStatus('vacia')}
                  aria-pressed={draft.status === 'vacia'}
                  className={`flex min-h-[50px] items-center justify-center gap-2 rounded-xl border-2 text-base font-extrabold tracking-wide transition active:scale-[0.98] ${
                    draft.status === 'vacia'
                      ? 'border-[#C2410C] bg-[#C2410C] text-white shadow-xs'
                      : 'border-orange-700/30 bg-orange-50/60 text-orange-950 hover:bg-orange-100/70'
                  }`}
                >
                  {draft.status === 'vacia' && (
                    <Check className="h-5 w-5" aria-hidden="true" />
                  )}
                  <span>VACÍA</span>
                </button>
              </div>

              {/* Sub-grilla dinámica */}
              {draft.status === 'prenada' && (
                <div className="grid grid-cols-6 gap-1.5 pt-0.5">
                  {monthsOptions.map((m) => {
                    const selected = draft.gestationMonths === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setValidationMessage('');
                          setDraft((prev) => ({ ...prev, gestationMonths: m }));
                        }}
                        aria-pressed={selected}
                        className={`font-mono-tabular min-h-[42px] rounded-lg border text-sm font-bold transition active:scale-[0.96] ${
                          selected
                            ? 'border-[#146C43] bg-[#146C43] text-white'
                            : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                        }`}
                      >
                        {m}m
                      </button>
                    );
                  })}
                </div>
              )}

              {draft.status === 'vacia' && (
                <div className="space-y-1.5 pt-0.5">
                  {/* Estructura */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {CORRAL_STRUCTURES.map((st: EmptyStructure) => {
                      const selected = draft.structure === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setValidationMessage('');
                            setDraft((prev) => ({ ...prev, structure: st }));
                          }}
                          aria-pressed={selected}
                          className={`min-h-[44px] rounded-lg border text-sm font-bold transition active:scale-[0.96] ${
                            selected
                              ? 'border-[#C2410C] bg-[#C2410C] text-white'
                              : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>

                  {/* Ovario */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['OI', 'OD'] as OvarySide[]).map((ov) => {
                      const selected = draft.ovary === ov;
                      return (
                        <button
                          key={ov}
                          type="button"
                          onClick={() => {
                            setValidationMessage('');
                            setDraft((prev) => ({ ...prev, ovary: ov }));
                          }}
                          aria-pressed={selected}
                          className={`min-h-[44px] rounded-lg border text-sm font-bold transition active:scale-[0.96] ${
                            selected
                              ? 'border-stone-900 bg-stone-900 text-white'
                              : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                          }`}
                        >
                          {ov}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {draft.status === null && (
                <div className="flex min-h-[48px] items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50/70 px-3 text-xs font-medium text-stone-500">
                  Selecciona Preñada o Vacía para desplegar opciones
                </div>
              )}
            </div>

            {/* PILAR 3: CONDICIÓN CORPORAL OBLIGATORIA */}
            <div className="mt-2 space-y-1.5 border-t border-stone-100 pt-2 sm:mt-3 sm:pt-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  3. Condición Corporal
                </span>
                <span
                  className={`font-mono-tabular text-xs font-bold ${
                    ccValue !== null ? 'text-stone-900' : 'text-stone-500'
                  }`}
                >
                  {ccValue !== null ? `CC: ${ccValue.toFixed(1)}` : 'Obligatoria'}
                </span>
              </div>

              {/* Fila superior: Entero */}
              <div className="grid grid-cols-3 gap-1.5">
                {CC_INTEGERS.map((intVal) => {
                  const selected = draft.ccInt === intVal;
                  return (
                    <button
                      key={intVal}
                      type="button"
                      onClick={() => {
                        setValidationMessage('');
                        setDraft((prev) => ({ ...prev, ccInt: intVal }));
                      }}
                      aria-pressed={selected}
                      aria-label={`Entero ${intVal}`}
                      className={`font-mono-tabular min-h-[44px] rounded-lg border text-base font-bold transition active:scale-[0.96] ${
                        selected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-900 hover:bg-stone-100'
                      }`}
                    >
                      {intVal}
                    </button>
                  );
                })}
              </div>

              {/* Fila inferior: Decimal */}
              <div className="grid grid-cols-5 gap-1.5">
                {CC_DECIMALS.map((decVal) => {
                  const selected = draft.ccDec === decVal;
                  const label = `.${Math.round(decVal * 10)}`;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setValidationMessage('');
                        setDraft((prev) => ({ ...prev, ccDec: decVal }));
                      }}
                      aria-pressed={selected}
                      aria-label={`Decimal ${label}`}
                      className={`font-mono-tabular min-h-[44px] rounded-lg border text-sm font-bold transition active:scale-[0.96] ${
                        selected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Guardar principal arriba de nota opcional en móvil para operar sin scroll */}
            <div className="mt-2.5 flex flex-col gap-2 border-t border-stone-100 pt-2.5 sm:mt-3 sm:flex-row-reverse">
              <button
                type="button"
                onClick={() => commitSave(draft)}
                className={`min-h-[48px] w-full rounded-xl px-4 text-sm font-bold transition active:scale-[0.98] whitespace-nowrap sm:w-auto sm:shrink-0 ${
                  isCaptureComplete(draft)
                    ? 'bg-[#146C43] text-white hover:bg-[#115937]'
                    : 'bg-stone-800 text-white hover:bg-stone-700'
                }`}
              >
                {editingId ? 'Actualizar' : 'Guardar y Siguiente'}
              </button>
              <input
                ref={noteInputRef}
                type="text"
                aria-label="Nota rápida"
                value={draft.note}
                onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="Nota rápida (opcional)..."
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none"
              />
            </div>

            {validationMessage && (
              <p role="alert" className="mt-2 text-xs font-semibold text-red-600">
                {validationMessage}
              </p>
            )}
          </section>

          {/* COLUMNA DERECHA / INFERIOR: LISTADO DE ANIMALES EVALUADOS */}
          <section
            aria-label="Animales evaluados en la jornada"
            className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-5"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-stone-900">
                  Animales Evaluados ({animals.length})
                </h2>
                <p className="text-xs text-stone-500">
                  Guardado automático local · Toca para editar o borrar
                </p>
              </div>
              <button
                type="button"
                onClick={onRequestResetSession}
                aria-label="Nueva Jornada / Limpiar Datos"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nueva Jornada</span>
              </button>
            </div>

            {animals.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500">
                Aún no se han registrado animales en esta jornada.
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {[...animals].reverse().map((animal) => (
                  <li
                    key={animal.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-sm font-bold text-stone-900">
                          {formatAnimalIdUI(animal.idType, animal.idValue)}
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            animal.status === 'prenada'
                              ? 'text-[#146C43]'
                              : 'text-[#C2410C]'
                          }`}
                        >
                          {animal.status === 'prenada'
                            ? `PREÑADA ${animal.gestationMonths}m`
                            : `VACÍA ${animal.structure} · ${animal.ovary}`}
                        </span>
                      </div>

                      <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                        CC {animal.cc.toFixed(1)}
                        {animal.status === 'prenada' && animal.fpp
                          ? ` · FPP ${formatDateDisplay(animal.fpp)}`
                          : ''}
                        {animal.note ? ` · ${animal.note}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(animal)}
                        aria-label={`Editar ${formatAnimalIdUI(animal.idType, animal.idValue)}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteAnimal(animal)}
                        aria-label={`Eliminar ${formatAnimalIdUI(animal.idType, animal.idValue)}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      <ConfirmDeleteAnimalModal
        isOpen={pendingDeleteAnimal !== null}
        moduleLabel="Jornada de Palpación Reproductiva"
        animalIdLabel={
          pendingDeleteAnimal
            ? formatAnimalIdUI(pendingDeleteAnimal.idType, pendingDeleteAnimal.idValue)
            : ''
        }
        animalSummary={
          pendingDeleteAnimal
            ? pendingDeleteAnimal.status === 'prenada'
              ? `PREÑADA ${pendingDeleteAnimal.gestationMonths}m · CC ${pendingDeleteAnimal.cc.toFixed(1)}`
              : `VACÍA ${pendingDeleteAnimal.structure} · ${pendingDeleteAnimal.ovary} · CC ${pendingDeleteAnimal.cc.toFixed(1)}`
            : ''
        }
        onCancel={() => setPendingDeleteAnimal(null)}
        onConfirm={() => {
          if (pendingDeleteAnimal) {
            onDeleteAnimal(pendingDeleteAnimal.id);
            if (editingId === pendingDeleteAnimal.id) {
              setEditingId(null);
              setDraft(createEmptyDraft());
            }
          }
          setPendingDeleteAnimal(null);
        }}
      />
    </div>
  );
};
