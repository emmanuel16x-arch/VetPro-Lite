import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  Edit3,
  FileCheck2,
  Hash,
  Moon,
  Radio,
  RotateCcw,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MilkEntry, MilkSessionState, MilkShift } from '../types/milk';
import type { IdType, SessionInfo } from '../types/vet';
import {
  calculateMilkStatistics,
  consolidateMilkRecords,
  findShiftMilkEntry,
  formatMilkIdUI,
  getMilkEntryIdType,
  getNextMilkSnNumber,
  parseMilkKgInput,
} from '../utils/milkLogic';
import { playRfidBeep, playSaveSuccessBeep } from '../utils/soundEngine';
import { extractRfidLast6, formatAnimalIdUI } from '../utils/vetLogic';
import { ConfirmDeleteAnimalModal } from './ConfirmDeleteAnimalModal';
import { ResetMilkModal } from './ResetMilkModal';

interface MilkScreenProps {
  session: SessionInfo;
  milkState: MilkSessionState;
  onOpenActivitySelector: () => void;
  onGoToReport: () => void;
  onChangeShift: (shift: MilkShift) => void;
  onToggleSound: () => void;
  onSaveEntry: (
    entry: Omit<MilkEntry, 'id' | 'timestamp'>,
    existingId?: string
  ) => void;
  onDeleteEntry: (id: string) => void;
  onResetMilk: () => void;
}

type ListFilterMode = 'shift' | 'all' | 'consolidated';

export const MilkScreen: React.FC<MilkScreenProps> = ({
  session,
  milkState,
  onOpenActivitySelector,
  onGoToReport,
  onChangeShift,
  onToggleSound,
  onSaveEntry,
  onDeleteEntry,
  onResetMilk,
}) => {
  const { entries, activeShift } = milkState;
  const soundEnabled = milkState.soundEnabled ?? true;

  const consolidated = useMemo(() => consolidateMilkRecords(entries), [entries]);
  const stats = useMemo(() => calculateMilkStatistics(consolidated), [consolidated]);

  const currentShiftEntries = useMemo(
    () => entries.filter((e) => e.shift === activeShift),
    [activeShift, entries]
  );
  const currentShiftTotalKg = useMemo(
    () => currentShiftEntries.reduce((acc, e) => acc + e.kg, 0),
    [currentShiftEntries]
  );

  const [idType, setIdType] = useState<IdType | null>(null);
  const [idValue, setIdValue] = useState('');
  const [kgInput, setKgInput] = useState('');
  const [notes, setNotes] = useState('');
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MilkEntry | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const [rfidBuffer, setRfidBuffer] = useState('');
  const [listFilter, setListFilter] = useState<ListFilterMode>('shift');

  const rfidInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const kgInputRef = useRef<HTMLInputElement | null>(null);
  const notesInputRef = useRef<HTMLInputElement | null>(null);
  const windowScanBufferRef = useRef('');
  const windowScanTimerRef = useRef<number | null>(null);
  const rfidIdleTimerRef = useRef<number | null>(null);

  const [validationMessage, setValidationMessage] = useState('');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [flashKey, setFlashKey] = useState(0);

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<MilkEntry | null>(null);

  const effectiveShift: MilkShift = editingEntry ? editingEntry.shift : activeShift;

  const focusRfidFieldSafely = useCallback(() => {
    if (rfidInputRef.current && !manualOpen) {
      rfidInputRef.current.focus({ preventScroll: true });
    }
  }, [manualOpen]);

  const focusKgFieldSafely = useCallback(() => {
    window.setTimeout(() => {
      if (kgInputRef.current) {
        kgInputRef.current.focus({ preventScroll: true });
        kgInputRef.current.select();
      }
    }, 35);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      focusRfidFieldSafely();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusRfidFieldSafely]);

  const matchedPreviousAm = useMemo(() => {
    if (effectiveShift !== 'PM' || idType === null || idType === 'sn' || !idValue.trim()) {
      return undefined;
    }
    return findShiftMilkEntry(entries, idValue, 'AM');
  }, [effectiveShift, entries, idType, idValue]);

  const matchedSameShift = useMemo(() => {
    if (editingEntry || idType === null || idType === 'sn' || !idValue.trim()) {
      return undefined;
    }
    return findShiftMilkEntry(entries, idValue, effectiveShift);
  }, [editingEntry, effectiveShift, entries, idType, idValue]);

  const handleResolvedIdentifier = useCallback(
    (nextIdType: IdType, nextIdValue: string) => {
      playRfidBeep(soundEnabled);
      setValidationMessage('');
      setIdType(nextIdType);
      setIdValue(nextIdValue);
      focusKgFieldSafely();
    },
    [focusKgFieldSafely, soundEnabled]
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
        activeEl === kgInputRef.current ||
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
    const nextSn = String(getNextMilkSnNumber(entries));
    setManualOpen(false);
    setManualValue('');
    handleResolvedIdentifier('sn', nextSn);
  };

  const handleClearId = () => {
    setIdType(null);
    setIdValue('');
    setRfidBuffer('');
    window.setTimeout(() => focusRfidFieldSafely(), 20);
  };

  const handleSaveSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsedKg = parseMilkKgInput(kgInput);

    if (!idType || !idValue.trim()) {
      setValidationMessage('Ingresa primero la identificación del animal (RFID, Manual o S/N).');
      focusRfidFieldSafely();
      return;
    }

    if (parsedKg === null) {
      setValidationMessage('Ingresa un peso de leche válido en kg (ej. 8.5).');
      focusKgFieldSafely();
      return;
    }

    const payload: Omit<MilkEntry, 'id' | 'timestamp'> = {
      chipId: idValue.trim(),
      isManual: idType === 'manual',
      isNoId: idType === 'sn',
      shift: effectiveShift,
      kg: parsedKg,
      notes: notes.trim(),
    };

    onSaveEntry(payload, editingEntry?.id);
    playSaveSuccessBeep(soundEnabled);

    const idLabel = formatAnimalIdUI(idType, payload.chipId);
    setLastSavedLabel(
      editingEntry
        ? `Actualizado (${payload.shift}): ${idLabel} · ${payload.kg.toFixed(1)} kg`
        : `Guardado (${payload.shift}): ${idLabel} · ${payload.kg.toFixed(1)} kg`
    );
    setFlashKey((k) => k + 1);
    setValidationMessage('');
    setIdType(null);
    setIdValue('');
    setKgInput('');
    setNotes('');
    setNotesExpanded(false);
    setRfidBuffer('');
    setManualOpen(false);
    setManualValue('');
    if (editingEntry) {
      setEditingEntry(null);
    }

    window.setTimeout(() => {
      focusRfidFieldSafely();
    }, 40);
  };

  const handleStartEdit = (entry: MilkEntry) => {
    setEditingEntry(entry);
    setIdType(getMilkEntryIdType(entry));
    setIdValue(entry.chipId);
    setKgInput(String(entry.kg));
    setNotes(entry.notes ?? '');
    setNotesExpanded(Boolean(entry.notes?.trim()));
    setValidationMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    focusKgFieldSafely();
  };

  const handleCancelEdit = () => {
    setEditingEntry(null);
    setIdType(null);
    setIdValue('');
    setKgInput('');
    setNotes('');
    setNotesExpanded(false);
    setValidationMessage('');
    window.setTimeout(() => focusRfidFieldSafely(), 40);
  };

  const displayedEntries = useMemo(() => {
    if (listFilter === 'shift') {
      return [...currentShiftEntries].reverse();
    }
    return [...entries].reverse();
  }, [currentShiftEntries, entries, listFilter]);

  const isReadyToSave =
    idType !== null &&
    idValue.trim().length > 0 &&
    parseMilkKgInput(kgInput) !== null;

  return (
    <div className="min-h-screen bg-[#F6F7F4] pb-12 text-[#111815]">
      {/* Barra superior fija con Selector de Turno AM / PM */}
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
                  · Leche ({session.species === 'bufalino' ? 'Bufalino' : 'Bovino'})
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
                aria-label="Reiniciar pesaje de leche"
                title="Reiniciar pesaje de leche"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>

              <button
                type="button"
                onClick={onGoToReport}
                aria-label="Finalizar Pesaje de Leche e Ir a Cierre"
                title="Finalizar Pesaje de Leche e Ir a Cierre"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#146C43] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#115937] whitespace-nowrap shrink-0"
              >
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Finalizar / Ir a Cierre →</span>
                <span className="sm:hidden">Cierre →</span>
              </button>
            </div>
          </div>

          {/* Selector de Turno AM / PM + Resumen en Vivo Compacto */}
          <div className="mt-2 flex flex-col gap-2 border-t border-stone-100 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Selector de turno de ordeño"
              className="grid grid-cols-2 gap-2 sm:flex sm:items-center"
            >
              <button
                type="button"
                onClick={() => onChangeShift('AM')}
                aria-pressed={activeShift === 'AM'}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-4 py-1.5 text-xs font-extrabold transition active:scale-[0.98] sm:text-sm whitespace-nowrap ${
                  activeShift === 'AM'
                    ? 'border-[#146C43] bg-[#146C43] text-white shadow-xs'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span>AM (Mañana)</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeShift('PM')}
                aria-pressed={activeShift === 'PM'}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 px-4 py-1.5 text-xs font-extrabold transition active:scale-[0.98] sm:text-sm whitespace-nowrap ${
                  activeShift === 'PM'
                    ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span>PM (Tarde)</span>
              </button>
            </div>

            <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs font-bold sm:justify-end">
              <span className="text-stone-900">
                Turno {activeShift}: {currentShiftEntries.length} (
                {currentShiftTotalKg.toFixed(1)} kg)
              </span>
              <span className="text-[#146C43] sm:text-sm">
                Total Día: {stats.totalMilkKg.toFixed(1)} kg ({stats.totalAnimals}{' '}
                {stats.totalAnimals === 1 ? 'animal' : 'animales'})
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* PANEL DE CAPTURA EN SALA DE ORDEÑO */}
          <section
            key={flashKey}
            aria-label="Panel de captura de pesaje de leche"
            className={`rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs sm:p-5 lg:col-span-7 ${
              flashKey > 0 ? 'animate-save-flash' : ''
            }`}
          >
            {/* Indicador claro de Turno Activo */}
            <div
              className={`mb-3.5 flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                effectiveShift === 'AM'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : 'border-stone-300 bg-stone-100 text-stone-900'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {effectiveShift === 'AM' ? (
                  <Sun className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-stone-800" aria-hidden="true" />
                )}
                <span>
                  {editingEntry
                    ? `Editando registro (${editingEntry.shift})`
                    : `Turno activo: ${
                        activeShift === 'AM' ? 'AM (Mañana)' : 'PM (Tarde)'
                      }`}
                </span>
              </span>
              {editingEntry ? (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="underline hover:opacity-80"
                >
                  Cancelar
                </button>
              ) : (
                <span className="font-mono-tabular text-[11px] font-semibold opacity-80">
                  AM+PM vinculados: {stats.animalsWithBothShifts}
                </span>
              )}
            </div>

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
                <div className="space-y-2">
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

                  {/* Badge verde informativo en PM si existe registro previo en AM */}
                  {matchedPreviousAm && (
                    <div
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-[#146C43]"
                    >
                      <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="font-mono-tabular">
                        AM previo: {matchedPreviousAm.kg.toFixed(1)} kg
                      </span>
                    </div>
                  )}

                  {/* Aviso discreto si ya existe registro en este mismo turno */}
                  {matchedSameShift && (
                    <p className="text-xs font-semibold text-amber-800">
                      Ya registrado en {effectiveShift} ({matchedSameShift.kg.toFixed(1)} kg): al
                      guardar se actualizará este turno.
                    </p>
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
                        ref={rfidInputRef}
                        id="milk-rfid-input"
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

            {/* 2. PESO DE LECHE (KG) + OBSERVACIÓN COLAPSABLE + GUARDAR */}
            <form
              onSubmit={handleSaveSubmit}
              className="mt-3.5 space-y-3 border-t border-stone-100 pt-3"
              noValidate
            >
              <div>
                <label
                  htmlFor="milk-kg-input"
                  className="mb-1.5 flex items-center justify-between text-xs font-bold tracking-wide text-stone-600 uppercase"
                >
                  <span>2. Peso de Leche (kg) · Turno {effectiveShift}</span>
                  <span className="font-normal text-stone-500 normal-case">
                    Enter para guardar
                  </span>
                </label>
                <div className="relative">
                  <Droplets
                    className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#146C43]"
                    aria-hidden="true"
                  />
                  <input
                    ref={kgInputRef}
                    id="milk-kg-input"
                    type="text"
                    inputMode="decimal"
                    value={kgInput}
                    onChange={(e) => {
                      setKgInput(e.target.value);
                      if (validationMessage) setValidationMessage('');
                    }}
                    placeholder="Ej. 8.5"
                    className="font-mono-tabular min-h-[60px] w-full rounded-xl border-2 border-stone-300 bg-white py-2.5 pr-14 pl-11 text-2xl font-extrabold text-stone-950 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                  <span className="font-mono-tabular pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-base font-bold text-stone-500">
                    kg
                  </span>
                </div>
              </div>

              {/* Observación opcional colapsable / discreta */}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setNotesExpanded((v) => !v);
                    window.setTimeout(() => notesInputRef.current?.focus(), 40);
                  }}
                  aria-expanded={notesExpanded}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-stone-900"
                >
                  {notesExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Observación opcional</span>
                </button>

                {notesExpanded && (
                  <input
                    ref={notesInputRef}
                    id="milk-note-input"
                    type="text"
                    aria-label="Observación de pesaje de leche"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Cuarto inflamado, recién parida..."
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none"
                  />
                )}
              </div>

              <button
                type="submit"
                className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-bold transition active:scale-[0.99] ${
                  isReadyToSave
                    ? 'bg-[#146C43] text-white hover:bg-[#115937]'
                    : 'bg-stone-900 text-white hover:bg-stone-800'
                }`}
              >
                <Check className="h-5 w-5" aria-hidden="true" />
                <span>
                  {editingEntry
                    ? 'Actualizar Pesaje'
                    : `Guardar Pesaje (${effectiveShift})`}
                </span>
              </button>
            </form>

            {validationMessage && (
              <p role="alert" className="mt-2.5 text-xs font-semibold text-red-600">
                {validationMessage}
              </p>
            )}
          </section>

          {/* LISTADO DE REGISTROS Y VISTA CONSOLIDADA */}
          <section
            aria-label="Registros recientes de pesaje de leche"
            className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 lg:col-span-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-stone-900">
                  Registros de Ordeño ({entries.length})
                </h2>
                <p className="text-xs text-stone-500">
                  Guardado inmediato en este dispositivo
                </p>
              </div>
            </div>

            {/* Filtro rápido de lista: Turno Activo / Todos / Consolidado */}
            <div className="mt-3 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setListFilter('shift')}
                aria-pressed={listFilter === 'shift'}
                className={`min-h-[38px] rounded-lg border px-2 text-xs font-bold transition ${
                  listFilter === 'shift'
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                Turno {activeShift} ({currentShiftEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setListFilter('all')}
                aria-pressed={listFilter === 'all'}
                className={`min-h-[38px] rounded-lg border px-2 text-xs font-bold transition ${
                  listFilter === 'all'
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                Todos ({entries.length})
              </button>
              <button
                type="button"
                onClick={() => setListFilter('consolidated')}
                aria-pressed={listFilter === 'consolidated'}
                className={`min-h-[38px] rounded-lg border px-2 text-xs font-bold transition ${
                  listFilter === 'consolidated'
                    ? 'border-[#146C43] bg-[#146C43] text-white'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                }`}
              >
                AM+PM ({consolidated.length})
              </button>
            </div>

            {listFilter === 'consolidated' ? (
              consolidated.length === 0 ? (
                <div className="py-10 text-center text-sm text-stone-500">
                  Aún no hay animales consolidados en esta jornada.
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-stone-100">
                  {[...consolidated].reverse().map((row, idx) => {
                    const rowNum = consolidated.length - idx;
                    const idLabel = formatMilkIdUI(row);
                    return (
                      <li key={row.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tabular text-xs font-bold text-stone-400">
                              #{rowNum}
                            </span>
                            <span className="font-mono-tabular text-sm font-bold text-stone-900">
                              {idLabel}
                            </span>
                          </div>
                          <span className="font-mono-tabular text-sm font-extrabold text-[#146C43]">
                            {row.totalKg.toFixed(1)} kg
                          </span>
                        </div>
                        <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                          AM: {row.amKg !== null ? `${row.amKg.toFixed(1)} kg` : '—'} ·
                          PM: {row.pmKg !== null ? `${row.pmKg.toFixed(1)} kg` : '—'}
                          {row.notes ? ` · ${row.notes}` : ''}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : displayedEntries.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500">
                {listFilter === 'shift'
                  ? `Aún no se han registrado pesajes en el turno ${activeShift}.`
                  : 'Aún no se han registrado pesajes de leche.'}
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-stone-100">
                {displayedEntries.map((entry, idx) => {
                  const rowNum = displayedEntries.length - idx;
                  const idLabel = formatMilkIdUI(entry);
                  return (
                    <li
                      key={entry.id}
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
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                              entry.shift === 'AM'
                                ? 'bg-emerald-100 text-[#146C43]'
                                : 'bg-stone-200 text-stone-800'
                            }`}
                          >
                            {entry.shift}
                          </span>
                        </div>
                        <p className="font-mono-tabular mt-0.5 text-xs font-bold text-stone-800">
                          {entry.kg.toFixed(1)} kg
                          {entry.notes ? (
                            <span className="font-sans font-normal text-stone-600">
                              {' '}
                              · {entry.notes}
                            </span>
                          ) : (
                            ''
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(entry)}
                          aria-label={`Editar ${idLabel} ${entry.shift}`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteEntry(entry)}
                          aria-label={`Eliminar ${idLabel} ${entry.shift}`}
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

      <ResetMilkModal
        isOpen={resetModalOpen}
        entryCount={entries.length}
        onClose={() => setResetModalOpen(false)}
        onConfirmReset={() => {
          onResetMilk();
          setEditingEntry(null);
          setIdType(null);
          setIdValue('');
          setKgInput('');
          setNotes('');
          setNotesExpanded(false);
          setValidationMessage('');
          setLastSavedLabel('');
          setResetModalOpen(false);
        }}
      />

      <ConfirmDeleteAnimalModal
        isOpen={pendingDeleteEntry !== null}
        moduleLabel="Jornada de Pesaje de Leche"
        animalIdLabel={pendingDeleteEntry ? formatMilkIdUI(pendingDeleteEntry) : ''}
        animalSummary={
          pendingDeleteEntry
            ? `Turno ${pendingDeleteEntry.shift} · ${pendingDeleteEntry.kg.toFixed(1)} kg${
                pendingDeleteEntry.notes ? ` · ${pendingDeleteEntry.notes}` : ''
              }`
            : ''
        }
        onCancel={() => setPendingDeleteEntry(null)}
        onConfirm={() => {
          if (pendingDeleteEntry) {
            onDeleteEntry(pendingDeleteEntry.id);
            if (editingEntry?.id === pendingDeleteEntry.id) {
              handleCancelEdit();
            }
          }
          setPendingDeleteEntry(null);
        }}
      />
    </div>
  );
};
