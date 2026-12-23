import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  MapPin,
  RotateCcw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { DOCTOR_INFO } from '../constants/doctorAssets';
import type { SessionInfo, Species } from '../types/vet';
import {
  GESTATION_DAYS,
  formatDateDisplay,
  formatDateMaskDMY,
  parseDMYToISO,
} from '../utils/vetLogic';
import { PWAInstallButton } from './PWAInstallButton';

interface SessionSetupScreenProps {
  session: SessionInfo;
  palpationCount: number;
  inventoryCount: number;
  weightCount: number;
  milkCount: number;
  calfCount: number;
  onStartSession: (updatedSession: SessionInfo) => void;
  onRequestResetPalpation: () => void;
  onRequestResetInventory: () => void;
  onRequestResetWeight: () => void;
  onRequestResetMilk: () => void;
  onRequestResetCalf: () => void;
}

export const SessionSetupScreen: React.FC<SessionSetupScreenProps> = ({
  session,
  palpationCount,
  inventoryCount,
  weightCount,
  milkCount,
  calfCount,
  onStartSession,
  onRequestResetPalpation,
  onRequestResetInventory,
  onRequestResetWeight,
  onRequestResetMilk,
  onRequestResetCalf,
}) => {
  const [species, setSpecies] = useState<Species>(session.species);
  const [farmName, setFarmName] = useState(session.farmName);
  const [ownerName, setOwnerName] = useState(session.ownerName);
  const [lotName, setLotName] = useState(session.lotName);
  const [date, setDate] = useState(session.date);
  const [dateText, setDateText] = useState(() => formatDateDisplay(session.date));
  const [farmError, setFarmError] = useState('');
  const [dateError, setDateError] = useState('');
  const nativePickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSpecies(session.species);
    setFarmName(session.farmName);
    setOwnerName(session.ownerName);
    setLotName(session.lotName);
    setDate(session.date);
    setDateText(formatDateDisplay(session.date));
  }, [session.species, session.farmName, session.ownerName, session.lotName, session.date]);

  const hasSavedData =
    palpationCount > 0 ||
    inventoryCount > 0 ||
    weightCount > 0 ||
    milkCount > 0 ||
    calfCount > 0;
  const speciesChangedWithData = hasSavedData && species !== session.species;
  const dateChangedWithPalpation = palpationCount > 0 && date !== session.date;
  const willRecalculate = speciesChangedWithData || dateChangedWithPalpation;

  const handleDateTextChange = (rawVal: string) => {
    const masked = formatDateMaskDMY(rawVal);
    setDateText(masked);
    if (dateError) setDateError('');

    if (masked.length === 10) {
      const parsedIso = parseDMYToISO(masked);
      if (parsedIso) {
        setDate(parsedIso);
      }
    }
  };

  const handleDateTextBlur = () => {
    const parsedIso = parseDMYToISO(dateText);
    if (!parsedIso) {
      setDateError('Ingresa una fecha válida en formato DD/MM/AAAA.');
    } else {
      setDateError('');
      setDate(parsedIso);
      setDateText(formatDateDisplay(parsedIso));
    }
  };

  const handleNativePickerChange = (isoVal: string) => {
    if (!isoVal) return;
    setDate(isoVal);
    setDateText(formatDateDisplay(isoVal));
    setDateError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFarm = farmName.trim();
    const parsedIso = parseDMYToISO(dateText);

    if (!cleanFarm) {
      setFarmError('Ingresa el nombre de la finca o hato para iniciar.');
    } else {
      setFarmError('');
    }

    if (!parsedIso) {
      setDateError('Ingresa una fecha válida en formato DD/MM/AAAA.');
    } else {
      setDateError('');
    }

    if (!cleanFarm || !parsedIso) {
      return;
    }

    onStartSession({
      species,
      farmName: cleanFarm,
      ownerName: ownerName.trim(),
      lotName: lotName.trim(),
      date: parsedIso,
      started: true,
    });
  };

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#111815]">
      {/* Encabezado unificado */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/logo-cropped.png"
              alt="Logo Dr. Emmanuel Rivera"
              className="h-9 w-9 shrink-0 rounded-full object-cover"
            />
            <span className="font-display text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 sm:text-lg">
              VetPro Lite
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-6 lg:py-8">
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 lg:items-start">
          {/* Membrete del Médico Veterinario (protagonista arriba en móvil, izquierda en escritorio) */}
          <section className="rounded-2xl border border-stone-200 border-t-4 border-t-[#146C43] bg-white p-5 shadow-xs sm:p-6 lg:col-span-5">
            <div className="flex items-center gap-4">
              <img
                src="/logo-cropped.png"
                alt="Emblema MV. Emmanuel Rivera"
                className="h-16 w-16 shrink-0 rounded-full border border-stone-200 object-cover ring-2 ring-[#146C43]/15 sm:h-20 sm:w-20"
              />
              <div className="min-w-0">
                <h1 className="font-display text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
                  {DOCTOR_INFO.fullName}
                </h1>
                <p className="text-sm font-semibold text-[#146C43] sm:text-base">
                  {DOCTOR_INFO.title}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1 border-t border-stone-100 pt-3.5 text-xs text-stone-600 sm:text-[13px]">
              <p className="font-semibold text-stone-800">{DOCTOR_INFO.credentials}</p>
              <p className="font-mono-tabular text-stone-700">
                Tel / WhatsApp: {DOCTOR_INFO.phone}
              </p>
            </div>

            <div className="mt-3.5 border-t border-stone-100 pt-3.5 text-xs leading-relaxed text-stone-600">
              <div className="flex items-center gap-2 font-semibold text-stone-900">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#146C43]" aria-hidden="true" />
                <span>Operación Offline en Manga</span>
              </div>
              <p className="mt-1">
                Captura a una sola mano compatible con bastón RFID Bluetooth, guardado
                automático en el dispositivo y exportación directa de informe PDF.
              </p>
            </div>
          </section>

          {/* Formulario de Apertura de Jornada */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 lg:col-span-7">
            <div className="mb-5">
              <h2 className="font-display text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
                Apertura de Jornada
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Configura los datos del lote antes de entrar al corral.
              </p>
            </div>

            {hasSavedData && (
              <div
                role="status"
                aria-label="Registros activos en el dispositivo"
                className="mb-5 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-amber-950"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <p className="text-xs leading-relaxed font-medium">
                      Hay datos activos guardados en este dispositivo:{' '}
                      <strong className="font-mono-tabular">
                        {palpationCount} en Palpación
                      </strong>
                      {' · '}
                      <strong className="font-mono-tabular">
                        {inventoryCount} en Inventario
                      </strong>
                      {' · '}
                      <strong className="font-mono-tabular">
                        {weightCount} en Pesaje
                      </strong>
                      {' · '}
                      <strong className="font-mono-tabular">
                        {milkCount} en Leche
                      </strong>
                      {' · '}
                      <strong className="font-mono-tabular">
                        {calfCount} en Crías
                      </strong>
                      . Si cambias de finca, reinicia cada módulo antes de continuar.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {palpationCount > 0 && (
                        <button
                          type="button"
                          onClick={onRequestResetPalpation}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reiniciar Palpación</span>
                        </button>
                      )}
                      {inventoryCount > 0 && (
                        <button
                          type="button"
                          onClick={onRequestResetInventory}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reiniciar Inventario</span>
                        </button>
                      )}
                      {weightCount > 0 && (
                        <button
                          type="button"
                          onClick={onRequestResetWeight}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reiniciar Pesaje</span>
                        </button>
                      )}
                      {milkCount > 0 && (
                        <button
                          type="button"
                          onClick={onRequestResetMilk}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reiniciar Leche</span>
                        </button>
                      )}
                      {calfCount > 0 && (
                        <button
                          type="button"
                          onClick={onRequestResetCalf}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reiniciar Crías</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Especie (Selector táctil obligatorio) */}
              <div>
                <span className="mb-2 block text-sm font-semibold text-stone-800">
                  Especie a Evaluar <span className="text-red-600">*</span>
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSpecies('bovino')}
                    aria-pressed={species === 'bovino'}
                    className={`relative flex min-h-[60px] flex-col items-start justify-center rounded-xl border-2 px-4 py-3 text-left transition ${
                      species === 'bovino'
                        ? 'border-[#146C43] bg-emerald-50/70 text-emerald-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-base font-bold">Bovino</span>
                      {species === 'bovino' && (
                        <Check className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                      )}
                    </div>
                    <span className="font-mono-tabular text-xs font-medium text-stone-600">
                      {GESTATION_DAYS.bovino} días
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpecies('bufalino')}
                    aria-pressed={species === 'bufalino'}
                    className={`relative flex min-h-[60px] flex-col items-start justify-center rounded-xl border-2 px-4 py-3 text-left transition ${
                      species === 'bufalino'
                        ? 'border-[#146C43] bg-emerald-50/70 text-emerald-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-base font-bold">Bufalino</span>
                      {species === 'bufalino' && (
                        <Check className="h-4 w-4 text-[#146C43]" aria-hidden="true" />
                      )}
                    </div>
                    <span className="font-mono-tabular text-xs font-medium text-stone-600">
                      {GESTATION_DAYS.bufalino} días
                    </span>
                  </button>
                </div>
              </div>

              {/* Finca / Hato (obligatorio) */}
              <div>
                <label
                  htmlFor="farm-name"
                  className="mb-1.5 block text-sm font-semibold text-stone-800"
                >
                  Finca / Hato <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <MapPin
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400"
                    aria-hidden="true"
                  />
                  <input
                    id="farm-name"
                    type="text"
                    required
                    value={farmName}
                    onChange={(e) => {
                      setFarmName(e.target.value);
                      if (farmError) setFarmError('');
                    }}
                    placeholder="Ej. Hato La Esperanza"
                    className={`min-h-[48px] w-full rounded-xl border bg-white py-2.5 pr-4 pl-10 text-base text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 ${
                      farmError
                        ? 'border-red-500 focus:ring-red-200'
                        : 'border-stone-300 focus:border-[#146C43] focus:ring-emerald-100'
                    }`}
                  />
                </div>
                {farmError && (
                  <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
                    {farmError}
                  </p>
                )}
              </div>

              {/* Propietario / Lote */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="owner-name"
                    className="mb-1.5 block text-sm font-semibold text-stone-800"
                  >
                    Propietario / Encargado
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400"
                      aria-hidden="true"
                    />
                    <input
                      id="owner-name"
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Opcional"
                      className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-white py-2.5 pr-4 pl-10 text-base text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="lot-name"
                    className="mb-1.5 block text-sm font-semibold text-stone-800"
                  >
                    Lote / Potrero
                  </label>
                  <input
                    id="lot-name"
                    type="text"
                    value={lotName}
                    onChange={(e) => setLotName(e.target.value)}
                    placeholder="Ej. Lote Novillas"
                    className="min-h-[48px] w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>

              {/* Fecha (DD/MM/AAAA + botón de calendario) */}
              <div>
                <label
                  htmlFor="session-date"
                  className="mb-1.5 block text-sm font-semibold text-stone-800"
                >
                  Fecha de la Jornada (DD/MM/AAAA)
                </label>
                <div className="relative flex items-center">
                  <input
                    id="session-date"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={dateText}
                    onChange={(e) => handleDateTextChange(e.target.value)}
                    onBlur={handleDateTextBlur}
                    placeholder="DD/MM/AAAA"
                    aria-invalid={Boolean(dateError)}
                    className={`font-mono-tabular min-h-[48px] w-full rounded-xl border bg-white py-2.5 pr-14 pl-4 text-base text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 ${
                      dateError
                        ? 'border-red-500 focus:ring-red-200'
                        : 'border-stone-300 focus:border-[#146C43] focus:ring-emerald-100'
                    }`}
                  />
                  <div className="absolute right-1.5 flex h-[44px] w-[44px] items-center justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        const picker = nativePickerRef.current;
                        if (picker && typeof picker.showPicker === 'function') {
                          picker.showPicker();
                        } else {
                          picker?.click();
                        }
                      }}
                      aria-label="Abrir calendario"
                      className="flex h-[40px] w-[40px] items-center justify-center rounded-lg text-stone-600 transition hover:bg-stone-100 hover:text-[#146C43]"
                    >
                      <Calendar className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <input
                      ref={nativePickerRef}
                      type="date"
                      tabIndex={-1}
                      aria-label="Selector de fecha en calendario"
                      value={date}
                      onChange={(e) => handleNativePickerChange(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                </div>
                {dateError && (
                  <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
                    {dateError}
                  </p>
                )}
              </div>

              {/* Alerta de recálculo automático al editar especie o fecha con datos */}
              {willRecalculate && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-950"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    Al guardar estos cambios se recalcularán automáticamente{' '}
                    {speciesChangedWithData && dateChangedWithPalpation
                      ? 'las FPP de Palpación y las etiquetas etarias de Inventario'
                      : speciesChangedWithData
                      ? 'las FPP de Palpación (283d/310d) y las etiquetas de Inventario'
                      : 'las fechas probables de parto (FPP) de Palpación'}
                    .
                  </span>
                </div>
              )}

              {/* CTA Principal */}
              <button
                type="submit"
                className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#146C43] px-6 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#115937] active:scale-[0.99]"
              >
                <span>
                  {willRecalculate
                    ? 'Guardar y Recalcular Jornada'
                    : 'Iniciar Trabajo en Corral'}
                </span>
                <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};
