import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Edit3,
  FileCheck2,
  Hash,
  Link2,
  Radio,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { CalfRecord, CalfSessionState, CalfSex } from '../types/calf';
import type { IdType, SessionInfo } from '../types/vet';
import {
  calculateCalfStatistics,
  findDuplicateCalfChip,
  formatCalfSideIdUI,
  getCalfSexSpeciesLabel,
  getIdTypeFromFlags,
  getNextCalfSnNumber,
  getNextMotherSnNumber,
  hasRegisteredMotherChip,
} from '../utils/calfLogic';
import {
  playDuplicateAlertBeep,
  playRfidBeep,
  playSaveSuccessBeep,
} from '../utils/soundEngine';
import { extractRfidLast6, formatAnimalIdUI } from '../utils/vetLogic';
import { ConfirmDeleteAnimalModal } from './ConfirmDeleteAnimalModal';
import { ResetCalfModal } from './ResetCalfModal';

interface CalfScreenProps {
  session: SessionInfo;
  calfState: CalfSessionState;
  onOpenActivitySelector: () => void;
  onGoToReport: () => void;
  onToggleAutoSave: () => void;
  onToggleSound: () => void;
  onSaveRecord: (
    record: Omit<CalfRecord, 'id' | 'timestamp'>,
    existingId?: string
  ) => void;
  onDeleteRecord: (id: string) => void;
  onResetCalf: () => void;
}

export const CalfScreen: React.FC<CalfScreenProps> = ({
  session,
  calfState,
  onOpenActivitySelector,
  onGoToReport,
  onToggleAutoSave,
  onToggleSound,
  onSaveRecord,
  onDeleteRecord,
  onResetCalf,
}) => {
  const { records, autoSave } = calfState;
  const soundEnabled = calfState.soundEnabled ?? true;

  const stats = useMemo(() => calculateCalfStatistics(records), [records]);
  const femaleSpeciesLabel = getCalfSexSpeciesLabel('Hembra', session.species);
  const maleSpeciesLabel = getCalfSexSpeciesLabel('Macho', session.species);
  const femalePluralLabel = getCalfSexSpeciesLabel('Hembra', session.species, true);
  const malePluralLabel = getCalfSexSpeciesLabel('Macho', session.species, true);

  // Paso 1: Madre
  const [motherIdType, setMotherIdType] = useState<IdType | null>(null);
  const [motherIdValue, setMotherIdValue] = useState('');
  const [motherRfidBuffer, setMotherRfidBuffer] = useState('');
  const [motherManualOpen, setMotherManualOpen] = useState(false);
  const [motherManualValue, setMotherManualValue] = useState('');

  // Paso 2: Cría
  const [calfIdType, setCalfIdType] = useState<IdType | null>(null);
  const [calfIdValue, setCalfIdValue] = useState('');
  const [calfRfidBuffer, setCalfRfidBuffer] = useState('');
  const [calfManualOpen, setCalfManualOpen] = useState(false);
  const [calfManualValue, setCalfManualValue] = useState('');
  const [duplicateCalfAlert, setDuplicateCalfAlert] = useState<CalfRecord | null>(null);

  // Paso 3: Sexo (NUNCA se fija entre registros)
  const [selectedSex, setSelectedSex] = useState<CalfSex | null>(null);
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const motherRfidRef = useRef<HTMLInputElement | null>(null);
  const motherManualRef = useRef<HTMLInputElement | null>(null);
  const calfRfidRef = useRef<HTMLInputElement | null>(null);
  const calfManualRef = useRef<HTMLInputElement | null>(null);
  const notesInputRef = useRef<HTMLInputElement | null>(null);
  const windowScanBufferRef = useRef('');
  const windowScanTimerRef = useRef<number | null>(null);
  const motherIdleTimerRef = useRef<number | null>(null);
  const calfIdleTimerRef = useRef<number | null>(null);

  const [validationMessage, setValidationMessage] = useState('');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [flashKey, setFlashKey] = useState(0);

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [pendingDeleteRecord, setPendingDeleteRecord] = useState<CalfRecord | null>(
    null
  );

  const focusMotherRfidSafely = useCallback(() => {
    if (motherRfidRef.current && !motherManualOpen && !calfManualOpen) {
      motherRfidRef.current.focus({ preventScroll: true });
    }
  }, [calfManualOpen, motherManualOpen]);

  const focusCalfRfidSafely = useCallback(() => {
    window.setTimeout(() => {
      if (calfRfidRef.current) {
        calfRfidRef.current.focus({ preventScroll: true });
      }
    }, 35);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      focusMotherRfidSafely();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusMotherRfidSafely]);

  const isTwinWarningActive = useMemo(
    () => hasRegisteredMotherChip(records, motherIdType, motherIdValue, editingId),
    [editingId, motherIdType, motherIdValue, records]
  );

  const commitSavePair = useCallback(
    (params: {
      mType: IdType;
      mVal: string;
      cType: IdType;
      cVal: string;
      sex: CalfSex;
      obs: string;
      targetEditingId?: string | null;
    }) => {
      const payload: Omit<CalfRecord, 'id' | 'timestamp'> = {
        motherChipId: params.mVal.trim(),
        motherIsManual: params.mType === 'manual',
        motherIsNoId: params.mType === 'sn',
        calfChipId: params.cVal.trim(),
        calfIsManual: params.cType === 'manual',
        calfIsNoId: params.cType === 'sn',
        calfSex: params.sex,
        notes: params.obs.trim(),
      };

      onSaveRecord(payload, params.targetEditingId ?? undefined);
      playSaveSuccessBeep(soundEnabled);

      const mLabel = formatAnimalIdUI(params.mType, payload.motherChipId);
      const cLabel = formatAnimalIdUI(params.cType, payload.calfChipId);
      setLastSavedLabel(
        params.targetEditingId
          ? `Actualizado: ${mLabel} → ${cLabel}`
          : `Guardado: ${mLabel} → ${cLabel}`
      );
      setFlashKey((k) => k + 1);
      setValidationMessage('');
      setDuplicateCalfAlert(null);

      // Limpiar todos los campos y nunca fijar el sexo entre registros
      setMotherIdType(null);
      setMotherIdValue('');
      setMotherRfidBuffer('');
      setMotherManualOpen(false);
      setMotherManualValue('');

      setCalfIdType(null);
      setCalfIdValue('');
      setCalfRfidBuffer('');
      setCalfManualOpen(false);
      setCalfManualValue('');

      setSelectedSex(null);
      setNotes('');
      if (params.targetEditingId) {
        setEditingId(null);
      }

      window.setTimeout(() => {
        if (motherRfidRef.current) {
          motherRfidRef.current.focus({ preventScroll: true });
        }
      }, 45);
    },
    [onSaveRecord, soundEnabled]
  );

  // Auto-guardado reactivo si ya existe sexo y ambos IDs se completan
  useEffect(() => {
    if (!autoSave || editingId !== null) return;
    if (duplicateCalfAlert) return;
    if (
      motherIdType !== null &&
      motherIdValue.trim().length > 0 &&
      calfIdType !== null &&
      calfIdValue.trim().length > 0 &&
      selectedSex !== null
    ) {
      const timer = window.setTimeout(() => {
        commitSavePair({
          mType: motherIdType,
          mVal: motherIdValue,
          cType: calfIdType,
          cVal: calfIdValue,
          sex: selectedSex,
          obs: '',
          targetEditingId: null,
        });
      }, 90);
      return () => window.clearTimeout(timer);
    }
  }, [
    autoSave,
    calfIdType,
    calfIdValue,
    commitSavePair,
    duplicateCalfAlert,
    editingId,
    motherIdType,
    motherIdValue,
    selectedSex,
  ]);

  const resolveMotherId = useCallback(
    (type: IdType, value: string) => {
      playRfidBeep(soundEnabled);
      setValidationMessage('');
      setMotherIdType(type);
      setMotherIdValue(value);
      setMotherRfidBuffer('');
      setMotherManualOpen(false);
      setMotherManualValue('');
      if (calfIdType === null) {
        focusCalfRfidSafely();
      }
    },
    [calfIdType, focusCalfRfidSafely, soundEnabled]
  );

  const resolveCalfId = useCallback(
    (type: IdType, value: string, bypassDuplicate = false) => {
      const existing = bypassDuplicate
        ? undefined
        : findDuplicateCalfChip(records, type, value, editingId);

      if (existing) {
        playDuplicateAlertBeep(soundEnabled);
        setDuplicateCalfAlert(existing);
      } else {
        playRfidBeep(soundEnabled);
        setDuplicateCalfAlert(null);
      }

      setValidationMessage('');
      setCalfIdType(type);
      setCalfIdValue(value);
      setCalfRfidBuffer('');
      setCalfManualOpen(false);
      setCalfManualValue('');
    },
    [editingId, records, soundEnabled]
  );

  // Listener global HID Bluetooth: enruta al paso pendiente (Madre primero, luego Cría)
  useEffect(() => {
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl === motherRfidRef.current ||
        activeEl === motherManualRef.current ||
        activeEl === calfRfidRef.current ||
        activeEl === calfManualRef.current ||
        activeEl === notesInputRef.current
      ) {
        return;
      }
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const routeScan = (raw: string) => {
        const last6 = extractRfidLast6(raw);
        if (!last6) return;
        if (motherIdType === null) {
          resolveMotherId('chip', last6);
        } else if (calfIdType === null) {
          resolveCalfId('chip', last6);
        }
      };

      if (e.key === 'Enter') {
        const buffered = windowScanBufferRef.current;
        windowScanBufferRef.current = '';
        if (windowScanTimerRef.current) {
          window.clearTimeout(windowScanTimerRef.current);
          windowScanTimerRef.current = null;
        }
        if (buffered.replace(/\D/g, '').length >= 4) {
          e.preventDefault();
          routeScan(buffered);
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
            routeScan(payload);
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
  }, [calfIdType, motherIdType, resolveCalfId, resolveMotherId]);

  // Handlers Madre
  const handleMotherRfidChange = (val: string) => {
    setMotherRfidBuffer(val);
    if (motherIdleTimerRef.current) window.clearTimeout(motherIdleTimerRef.current);
    if (val.replace(/\D/g, '').length >= 6) {
      motherIdleTimerRef.current = window.setTimeout(() => {
        const last6 = extractRfidLast6(val);
        if (last6) resolveMotherId('chip', last6);
      }, 240);
    }
  };

  const handleMotherRfidKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (motherIdleTimerRef.current) window.clearTimeout(motherIdleTimerRef.current);
      const last6 = extractRfidLast6(motherRfidBuffer);
      if (last6) resolveMotherId('chip', last6);
    }
  };

  const handleConfirmMotherManual = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = motherManualValue.replace(/\D/g, '').trim();
    if (!cleaned) return;
    resolveMotherId('manual', cleaned);
  };

  const handleAssignMotherSN = () => {
    const nextSn = String(getNextMotherSnNumber(records));
    resolveMotherId('sn', nextSn);
  };

  // Handlers Cría
  const handleCalfRfidChange = (val: string) => {
    setCalfRfidBuffer(val);
    if (calfIdleTimerRef.current) window.clearTimeout(calfIdleTimerRef.current);
    if (val.replace(/\D/g, '').length >= 6) {
      calfIdleTimerRef.current = window.setTimeout(() => {
        const last6 = extractRfidLast6(val);
        if (last6) resolveCalfId('chip', last6);
      }, 240);
    }
  };

  const handleCalfRfidKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (calfIdleTimerRef.current) window.clearTimeout(calfIdleTimerRef.current);
      const last6 = extractRfidLast6(calfRfidBuffer);
      if (last6) resolveCalfId('chip', last6);
    }
  };

  const handleConfirmCalfManual = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = calfManualValue.replace(/\D/g, '').trim();
    if (!cleaned) return;
    resolveCalfId('manual', cleaned);
  };

  const handleAssignCalfSN = () => {
    const nextSn = String(getNextCalfSnNumber(records));
    resolveCalfId('sn', nextSn, true);
  };

  // Handler Sexo (Paso 3)
  const handleSelectSex = (sex: CalfSex) => {
    setValidationMessage('');
    if (
      autoSave &&
      !editingId &&
      !duplicateCalfAlert &&
      motherIdType !== null &&
      motherIdValue.trim().length > 0 &&
      calfIdType !== null &&
      calfIdValue.trim().length > 0
    ) {
      commitSavePair({
        mType: motherIdType,
        mVal: motherIdValue,
        cType: calfIdType,
        cVal: calfIdValue,
        sex,
        obs: '',
        targetEditingId: null,
      });
      return;
    }
    setSelectedSex(sex);
  };

  const handleManualSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!motherIdType || !motherIdValue.trim()) {
      setValidationMessage('Ingresa primero la identificación de la Madre.');
      focusMotherRfidSafely();
      return;
    }
    if (!calfIdType || !calfIdValue.trim()) {
      setValidationMessage('Ingresa la identificación de la Cría.');
      focusCalfRfidSafely();
      return;
    }
    if (!selectedSex) {
      setValidationMessage('Selecciona el sexo de la cría (Hembra o Macho).');
      return;
    }

    commitSavePair({
      mType: motherIdType,
      mVal: motherIdValue,
      cType: calfIdType,
      cVal: calfIdValue,
      sex: selectedSex,
      obs: notes,
      targetEditingId: editingId,
    });
  };

  const handleStartEdit = (rec: CalfRecord) => {
    setEditingId(rec.id);
    setMotherIdType(getIdTypeFromFlags(rec.motherIsManual, rec.motherIsNoId));
    setMotherIdValue(rec.motherChipId);
    setCalfIdType(getIdTypeFromFlags(rec.calfIsManual, rec.calfIsNoId));
    setCalfIdValue(rec.calfChipId);
    setSelectedSex(rec.calfSex);
    setNotes(rec.notes ?? '');
    setDuplicateCalfAlert(null);
    setValidationMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setMotherIdType(null);
    setMotherIdValue('');
    setCalfIdType(null);
    setCalfIdValue('');
    setSelectedSex(null);
    setNotes('');
    setDuplicateCalfAlert(null);
    setValidationMessage('');
    window.setTimeout(() => focusMotherRfidSafely(), 40);
  };

  const showManualSaveBlock = !autoSave || editingId !== null;
  const isPairComplete =
    motherIdType !== null &&
    motherIdValue.trim().length > 0 &&
    calfIdType !== null &&
    calfIdValue.trim().length > 0 &&
    selectedSex !== null;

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
                  · Crías ({session.species === 'bufalino' ? 'Bufalino' : 'Bovino'})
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
                aria-label="Reiniciar identificación de crías"
                title="Reiniciar identificación de crías"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>

              <button
                type="button"
                onClick={onGoToReport}
                aria-label="Finalizar Identificación de Crías e Ir a Cierre"
                title="Finalizar Identificación de Crías e Ir a Cierre"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#146C43] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#115937] whitespace-nowrap shrink-0"
              >
                <FileCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Ir a Cierre →</span>
                <span className="sm:hidden">Cierre →</span>
              </button>
            </div>
          </div>

          {/* Resumen en Vivo + Toggle Auto-Guardado */}
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-1.5">
            <div className="font-mono-tabular flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs font-bold">
              <span className="text-base font-extrabold text-stone-950 sm:text-lg">
                Pares: {stats.totalPairs}
              </span>
              <span className="text-[#146C43]">
                {femalePluralLabel}: {stats.femaleCount}
              </span>
              <span className="text-slate-800">
                {malePluralLabel}: {stats.maleCount}
              </span>
              {stats.twinsCount > 0 && (
                <span className="text-amber-700">
                  Gemelares: {stats.twinsCount}
                </span>
              )}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoSave}
              onClick={onToggleAutoSave}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border-2 px-3 py-1 text-xs font-extrabold transition active:scale-[0.98] whitespace-nowrap ${
                autoSave
                  ? 'border-[#146C43] bg-[#146C43] text-white'
                  : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Auto-Guardado: {autoSave ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 pt-2.5 sm:px-6 sm:pt-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* PANEL DE CAPTURA: MADRE -> CRÍA -> SEXO */}
          <section
            key={flashKey}
            aria-label="Panel de emparejamiento Madre-Hijo"
            className={`rounded-2xl border border-stone-200 bg-white p-3 shadow-xs sm:p-5 lg:col-span-7 ${
              flashKey > 0 ? 'animate-save-flash' : ''
            }`}
          >
            {editingId && (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950">
                <span>Editando par Madre-Hijo</span>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="underline hover:text-amber-800"
                >
                  Cancelar
                </button>
              </div>
            )}

            {/* PASO 1: IDENTIFICACIÓN DE LA MADRE */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  1. Identificación de la Madre
                </span>
                {lastSavedLabel && (
                  <span className="truncate text-xs font-semibold text-[#146C43]">
                    {lastSavedLabel}
                  </span>
                )}
              </div>

              {motherIdType !== null ? (
                <div className="space-y-2">
                  <div className="flex min-h-[48px] items-center justify-between rounded-xl border-2 border-stone-900 bg-stone-50 px-3.5 py-1.5">
                    <div className="flex items-center gap-2">
                      <Radio className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                      <span className="text-xs font-bold text-stone-500 uppercase">
                        Madre:
                      </span>
                      <span className="font-mono-tabular text-lg font-bold text-stone-900">
                        {formatAnimalIdUI(motherIdType, motherIdValue)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMotherIdType(null);
                        setMotherIdValue('');
                        window.setTimeout(() => focusMotherRfidSafely(), 20);
                      }}
                      aria-label="Limpiar identificación de la Madre"
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-white text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Aviso NO bloqueante para partos gemelares */}
                  {isTwinWarningActive && (
                    <div
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900"
                    >
                      <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Madre ya registrada (posible parto gemelar)</span>
                    </div>
                  )}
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
                        ref={motherRfidRef}
                        id="calf-mother-rfid"
                        type="text"
                        inputMode="none"
                        aria-label="Chip RFID de la Madre"
                        value={motherRfidBuffer}
                        onChange={(e) => handleMotherRfidChange(e.target.value)}
                        onKeyDown={handleMotherRfidKeyDown}
                        placeholder="Chip Madre..."
                        autoComplete="off"
                        className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 py-2 pr-2 pl-8 text-sm font-semibold text-stone-900 placeholder:text-stone-500 focus:border-[#146C43] focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    </div>

                    <button
                      type="button"
                      aria-label="Manual Madre"
                      onClick={() => {
                        setMotherManualOpen((v) => !v);
                        window.setTimeout(() => motherManualRef.current?.focus(), 40);
                      }}
                      className="col-span-3 flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white px-2 text-xs font-bold text-stone-800 hover:bg-stone-50 active:scale-[0.98]"
                    >
                      <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Manual</span>
                    </button>

                    <button
                      type="button"
                      aria-label="S/N Madre"
                      onClick={handleAssignMotherSN}
                      className="col-span-3 flex min-h-[48px] items-center justify-center rounded-xl border border-stone-800 bg-stone-900 px-2 text-xs font-bold text-white hover:bg-stone-800 active:scale-[0.98]"
                    >
                      S/N
                    </button>
                  </div>

                  {motherManualOpen && (
                    <form onSubmit={handleConfirmMotherManual} className="flex gap-2">
                      <input
                        ref={motherManualRef}
                        type="tel"
                        inputMode="numeric"
                        aria-label="Arete o hierro manual de la Madre"
                        value={motherManualValue}
                        onChange={(e) => setMotherManualValue(e.target.value)}
                        placeholder="Arete o hierro de la Madre..."
                        className="font-mono-tabular min-h-[46px] flex-1 rounded-xl border border-stone-300 bg-white px-3 text-base font-semibold text-stone-900 focus:border-[#146C43] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Confirmar Manual Madre"
                        className="min-h-[46px] rounded-xl bg-[#146C43] px-4 text-sm font-bold text-white"
                      >
                        OK
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* PASO 2: IDENTIFICACIÓN DE LA CRÍA */}
            <div className="mt-2.5 space-y-1.5 border-t border-stone-100 pt-2.5 sm:mt-3.5 sm:space-y-2 sm:pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  2. Identificación de la Cría ({femaleSpeciesLabel} / {maleSpeciesLabel})
                </span>
              </div>

              {duplicateCalfAlert && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950"
                >
                  <div className="flex items-start gap-2 font-bold">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      El identificador de cría ya fue usado previamente (Madre:{' '}
                      {formatCalfSideIdUI(
                        duplicateCalfAlert.motherChipId,
                        duplicateCalfAlert.motherIsManual,
                        duplicateCalfAlert.motherIsNoId
                      )}
                      ).
                    </span>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDuplicateCalfAlert(null);
                        setCalfIdType(null);
                        setCalfIdValue('');
                        focusCalfRfidSafely();
                      }}
                      className="min-h-[36px] rounded-lg border border-amber-300 bg-white px-3 py-1 font-bold text-amber-900"
                    >
                      Cambiar chip cría
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateCalfAlert(null)}
                      className="min-h-[36px] rounded-lg bg-amber-800 px-3 py-1 font-bold text-white"
                    >
                      Continuar igual
                    </button>
                  </div>
                </div>
              )}

              {calfIdType !== null ? (
                <div className="flex min-h-[48px] items-center justify-between rounded-xl border-2 border-[#146C43] bg-emerald-50/40 px-3.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                    <span className="text-xs font-bold text-[#146C43] uppercase">
                      Cría:
                    </span>
                    <span className="font-mono-tabular text-lg font-bold text-stone-900">
                      {formatAnimalIdUI(calfIdType, calfIdValue)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCalfIdType(null);
                      setCalfIdValue('');
                      setDuplicateCalfAlert(null);
                      focusCalfRfidSafely();
                    }}
                    aria-label="Limpiar identificación de la Cría"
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
                        ref={calfRfidRef}
                        id="calf-calf-rfid"
                        type="text"
                        inputMode="none"
                        aria-label="Chip RFID de la Cría"
                        value={calfRfidBuffer}
                        onChange={(e) => handleCalfRfidChange(e.target.value)}
                        onKeyDown={handleCalfRfidKeyDown}
                        placeholder="Chip Cría..."
                        autoComplete="off"
                        className="font-mono-tabular min-h-[48px] w-full rounded-xl border border-stone-300 bg-stone-50 py-2 pr-2 pl-8 text-sm font-semibold text-stone-900 placeholder:text-stone-500 focus:border-[#146C43] focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    </div>

                    <button
                      type="button"
                      aria-label="Manual Cría"
                      onClick={() => {
                        setCalfManualOpen((v) => !v);
                        window.setTimeout(() => calfManualRef.current?.focus(), 40);
                      }}
                      className="col-span-3 flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white px-2 text-xs font-bold text-stone-800 hover:bg-stone-50 active:scale-[0.98]"
                    >
                      <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Manual</span>
                    </button>

                    <button
                      type="button"
                      aria-label="S/N Cría"
                      onClick={handleAssignCalfSN}
                      className="col-span-3 flex min-h-[48px] items-center justify-center rounded-xl border border-stone-800 bg-stone-900 px-2 text-xs font-bold text-white hover:bg-stone-800 active:scale-[0.98]"
                    >
                      S/N
                    </button>
                  </div>

                  {calfManualOpen && (
                    <form onSubmit={handleConfirmCalfManual} className="flex gap-2">
                      <input
                        ref={calfManualRef}
                        type="tel"
                        inputMode="numeric"
                        aria-label="Arete o tatuaje manual de la Cría"
                        value={calfManualValue}
                        onChange={(e) => setCalfManualValue(e.target.value)}
                        placeholder="Arete o tatuaje de la Cría..."
                        className="font-mono-tabular min-h-[46px] flex-1 rounded-xl border border-stone-300 bg-white px-3 text-base font-semibold text-stone-900 focus:border-[#146C43] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Confirmar Manual Cría"
                        className="min-h-[46px] rounded-xl bg-[#146C43] px-4 text-sm font-bold text-white"
                      >
                        OK
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* PASO 3: SEXO DE LA CRÍA (NUNCA SE FIJA ENTRE REGISTROS) */}
            <div className="mt-2.5 space-y-2 border-t border-stone-100 pt-2.5 sm:mt-3.5 sm:space-y-2.5 sm:pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-stone-600 uppercase">
                  3. Sexo de la Cría
                </span>
                <span className="text-xs font-medium text-stone-500">
                  {autoSave && !editingId
                    ? 'Toca para guardar al instante'
                    : 'Selecciona y guarda abajo'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectSex('Hembra')}
                  aria-pressed={selectedSex === 'Hembra'}
                  className={`flex min-h-[54px] sm:min-h-[60px] flex-col items-center justify-center rounded-xl border-2 px-3 py-1.5 transition active:scale-[0.98] ${
                    selectedSex === 'Hembra'
                      ? 'border-[#146C43] bg-[#146C43] text-white shadow-xs'
                      : 'border-emerald-700/30 bg-emerald-50/60 text-emerald-950 hover:bg-emerald-100/70'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-base font-extrabold">
                    {selectedSex === 'Hembra' && (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    )}
                    Hembra
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      selectedSex === 'Hembra' ? 'text-emerald-100' : 'text-[#146C43]'
                    }`}
                  >
                    {femaleSpeciesLabel}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSex('Macho')}
                  aria-pressed={selectedSex === 'Macho'}
                  className={`flex min-h-[54px] sm:min-h-[60px] flex-col items-center justify-center rounded-xl border-2 px-3 py-1.5 transition active:scale-[0.98] ${
                    selectedSex === 'Macho'
                      ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                      : 'border-stone-300 bg-stone-50 text-stone-900 hover:bg-stone-100'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-base font-extrabold">
                    {selectedSex === 'Macho' && (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    )}
                    Macho
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      selectedSex === 'Macho' ? 'text-stone-300' : 'text-stone-600'
                    }`}
                  >
                    {maleSpeciesLabel}
                  </span>
                </button>
              </div>
            </div>

            {/* Guardar Registro (arriba) + Observación opcional (debajo) cuando Auto-Guardado OFF o en Edición */}
            {showManualSaveBlock && (
              <form
                onSubmit={handleManualSaveSubmit}
                className="mt-2.5 space-y-2.5 border-t border-stone-100 pt-2.5 sm:mt-3.5 sm:space-y-3 sm:pt-3"
                noValidate
              >
                <button
                  type="submit"
                  className={`flex min-h-[48px] sm:min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-bold transition active:scale-[0.99] ${
                    isPairComplete
                      ? 'bg-[#146C43] text-white hover:bg-[#115937]'
                      : 'bg-stone-900 text-white hover:bg-stone-800'
                  }`}
                >
                  <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{editingId ? 'Actualizar Registro' : 'Guardar Registro'}</span>
                </button>

                <div>
                  <label
                    htmlFor="calf-note-input"
                    className="mb-1 block text-xs font-bold tracking-wide text-stone-600 uppercase"
                  >
                    Observación (Opcional)
                  </label>
                  <input
                    ref={notesInputRef}
                    id="calf-note-input"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Gemelo, huérfano, bajo peso..."
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none"
                  />
                </div>
              </form>
            )}

            {validationMessage && (
              <p role="alert" className="mt-2.5 text-xs font-semibold text-red-600">
                {validationMessage}
              </p>
            )}
          </section>

          {/* LISTADO DE PARES MADRE-HIJO RECIENTES */}
          <section
            aria-label="Registros recientes Madre-Hijo"
            className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-5"
          >
            <div className="border-b border-stone-100 pb-3">
              <h2 className="font-display text-base font-bold text-stone-900">
                Pares Madre-Hijo ({records.length})
              </h2>
              <p className="text-xs text-stone-500">
                Más recientes arriba · Guardado aislado en este dispositivo
              </p>
            </div>

            {records.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500">
                Aún no se han identificado crías en esta jornada.
              </div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {[...records].reverse().map((rec, idx) => {
                  const rowNum = records.length - idx;
                  const mLabel = formatCalfSideIdUI(
                    rec.motherChipId,
                    rec.motherIsManual,
                    rec.motherIsNoId
                  );
                  const cLabel = formatCalfSideIdUI(
                    rec.calfChipId,
                    rec.calfIsManual,
                    rec.calfIsNoId
                  );
                  const sexSpecies = getCalfSexSpeciesLabel(rec.calfSex, session.species);
                  return (
                    <li
                      key={rec.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-tabular text-xs font-bold text-stone-400">
                            #{rowNum}
                          </span>
                          <span className="font-mono-tabular text-sm font-bold text-stone-900">
                            {mLabel}
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-stone-400"
                            aria-hidden="true"
                          />
                          <span className="font-mono-tabular text-sm font-bold text-[#146C43]">
                            {cLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-semibold text-stone-700">
                          <span
                            className={
                              rec.calfSex === 'Hembra'
                                ? 'text-[#146C43]'
                                : 'text-slate-800'
                            }
                          >
                            {rec.calfSex} ({sexSpecies})
                          </span>
                          {rec.notes ? (
                            <span className="font-normal text-stone-600">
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
                          aria-label={`Editar ${mLabel} hacia ${cLabel}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRecord(rec)}
                          aria-label={`Eliminar ${mLabel} hacia ${cLabel}`}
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

      <ResetCalfModal
        isOpen={resetModalOpen}
        recordCount={records.length}
        onClose={() => setResetModalOpen(false)}
        onConfirmReset={() => {
          onResetCalf();
          setEditingId(null);
          setMotherIdType(null);
          setMotherIdValue('');
          setCalfIdType(null);
          setCalfIdValue('');
          setSelectedSex(null);
          setNotes('');
          setDuplicateCalfAlert(null);
          setValidationMessage('');
          setLastSavedLabel('');
          setResetModalOpen(false);
        }}
      />

      <ConfirmDeleteAnimalModal
        isOpen={pendingDeleteRecord !== null}
        moduleLabel="Identificación de Crías (Madre-Hijo)"
        animalIdLabel={
          pendingDeleteRecord
            ? `${formatCalfSideIdUI(
                pendingDeleteRecord.motherChipId,
                pendingDeleteRecord.motherIsManual,
                pendingDeleteRecord.motherIsNoId
              )} → ${formatCalfSideIdUI(
                pendingDeleteRecord.calfChipId,
                pendingDeleteRecord.calfIsManual,
                pendingDeleteRecord.calfIsNoId
              )}`
            : ''
        }
        animalSummary={
          pendingDeleteRecord
            ? `${pendingDeleteRecord.calfSex} (${getCalfSexSpeciesLabel(
                pendingDeleteRecord.calfSex,
                session.species
              )})${pendingDeleteRecord.notes ? ` · ${pendingDeleteRecord.notes}` : ''}`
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
