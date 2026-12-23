import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Droplets,
  Link2,
  Scale,
  Stethoscope,
} from 'lucide-react';
import type { SessionInfo } from '../types/vet';
import { formatDateDisplay } from '../utils/vetLogic';
import { PWAInstallButton } from './PWAInstallButton';

interface ActivitySelectorScreenProps {
  session: SessionInfo;
  palpationCount: number;
  inventoryCount: number;
  weightCount: number;
  milkCount: number;
  calfCount: number;
  onEditSessionSetup: () => void;
  onSelectPalpation: () => void;
  onSelectInventory: () => void;
  onSelectWeight: () => void;
  onSelectMilk: () => void;
  onSelectCalf: () => void;
}

export const ActivitySelectorScreen: React.FC<ActivitySelectorScreenProps> = ({
  session,
  palpationCount,
  inventoryCount,
  weightCount,
  milkCount,
  calfCount,
  onEditSessionSetup,
  onSelectPalpation,
  onSelectInventory,
  onSelectWeight,
  onSelectMilk,
  onSelectCalf,
}) => {
  const speciesLabel = session.species === 'bufalino' ? 'Bufalino' : 'Bovino';

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#111815]">
      {/* Encabezado compacto */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/logo-cropped.png"
              alt="Logo VetPro Lite"
              className="h-9 w-9 shrink-0 rounded-full object-cover"
            />
            <span className="font-display text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 sm:text-lg">
              VetPro Lite
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onEditSessionSetup}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 transition hover:bg-stone-50 active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Editar Datos</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        {/* Resumen compacto del lote activo */}
        <section
          aria-label="Resumen del lote activo"
          className="rounded-2xl border border-stone-200 bg-white px-4 py-3.5 sm:px-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-stone-900 sm:text-xl">
                Selecciona la Actividad de Corral
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-stone-600 sm:text-sm">
                <span className="font-bold text-[#146C43]">{speciesLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-stone-900">{session.farmName}</span>
                {session.lotName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{session.lotName}</span>
                  </>
                )}
                {session.ownerName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{session.ownerName}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{formatDateDisplay(session.date)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Grid de 5 Tarjetas Tácticas */}
        <section aria-label="Módulos de trabajo en campo">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* 1. Jornada de Palpación (Activo · V1) */}
            <button
              type="button"
              onClick={onSelectPalpation}
              className="group flex min-h-[176px] flex-col justify-between rounded-2xl border-2 border-stone-200 bg-white p-5 text-left transition hover:border-[#146C43] hover:bg-emerald-50/20 active:scale-[0.99]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#146C43]">
                    <Stethoscope className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-[#146C43] whitespace-nowrap">
                    Activo · V1
                  </span>
                </div>

                <h2 className="font-display mt-4 text-lg font-bold text-stone-900">
                  1. Jornada de Palpación
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-stone-600">
                  Diagnóstico reproductivo, meses de gestación, FPP, estructuras ováricas, CC y reporte PDF.
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="font-mono-tabular text-xs font-semibold text-stone-700">
                  {palpationCount > 0
                    ? `${palpationCount} ${palpationCount === 1 ? 'evaluada' : 'evaluadas'}`
                    : 'Sin registros aún'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#146C43] group-hover:translate-x-0.5 transition-transform">
                  Entrar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </button>

            {/* 2. Jornada de Inventario (Activo · V2) */}
            <button
              type="button"
              onClick={onSelectInventory}
              className="group flex min-h-[176px] flex-col justify-between rounded-2xl border-2 border-stone-200 bg-white p-5 text-left transition hover:border-[#146C43] hover:bg-emerald-50/20 active:scale-[0.99]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#146C43]">
                    <ClipboardList className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-[#146C43] whitespace-nowrap">
                    Activo · V2
                  </span>
                </div>

                <h2 className="font-display mt-4 text-lg font-bold text-stone-900">
                  2. Jornada de Inventario
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-stone-600">
                  Conteo RFID / manual por categoría etaria y sexo, Modo Rápido en ráfaga y PDF de inventario.
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="font-mono-tabular text-xs font-semibold text-stone-700">
                  {inventoryCount > 0
                    ? `${inventoryCount} ${inventoryCount === 1 ? 'contado' : 'contados'}`
                    : 'Listo para contar'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#146C43] group-hover:translate-x-0.5 transition-transform">
                  Entrar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </button>

            {/* 3. Jornada de Pesaje Corporal (Activo · V2) */}
            <button
              type="button"
              onClick={onSelectWeight}
              className="group flex min-h-[176px] flex-col justify-between rounded-2xl border-2 border-stone-200 bg-white p-5 text-left transition hover:border-[#146C43] hover:bg-emerald-50/20 active:scale-[0.99]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#146C43]">
                    <Scale className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-[#146C43] whitespace-nowrap">
                    Activo · V2
                  </span>
                </div>

                <h2 className="font-display mt-4 text-lg font-bold text-stone-900">
                  3. Jornada de Pesaje Corporal
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-stone-600">
                  Pesaje en romana por chip o arete, salto automático al peso, Modo Fijo por sexo y PDF con rangos.
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="font-mono-tabular text-xs font-semibold text-stone-700">
                  {weightCount > 0
                    ? `${weightCount} ${weightCount === 1 ? 'pesado' : 'pesados'}`
                    : 'Listo para pesar'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#146C43] group-hover:translate-x-0.5 transition-transform">
                  Entrar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </button>

            {/* 4. Jornada de Pesaje de Leche (Activo · V3) */}
            <button
              type="button"
              onClick={onSelectMilk}
              className="group flex min-h-[176px] flex-col justify-between rounded-2xl border-2 border-stone-200 bg-white p-5 text-left transition hover:border-[#146C43] hover:bg-emerald-50/20 active:scale-[0.99]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#146C43]">
                    <Droplets className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-[#146C43] whitespace-nowrap">
                    Activo · V3
                  </span>
                </div>

                <h2 className="font-display mt-4 text-lg font-bold text-stone-900">
                  4. Jornada de Pesaje de Leche
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-stone-600">
                  Captura AM / PM por chip o arete, triangulación automática sin duplicar y reporte PDF con gráficas.
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="font-mono-tabular text-xs font-semibold text-stone-700">
                  {milkCount > 0
                    ? `${milkCount} ${milkCount === 1 ? 'pesaje' : 'pesajes'}`
                    : 'Listo para ordeñar'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#146C43] group-hover:translate-x-0.5 transition-transform">
                  Entrar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </button>

            {/* 5. Identificación de Crías / Madre-Hijo (Activo · V3) */}
            <button
              type="button"
              onClick={onSelectCalf}
              className="group flex min-h-[176px] flex-col justify-between rounded-2xl border-2 border-stone-200 bg-white p-5 text-left transition hover:border-[#146C43] hover:bg-emerald-50/20 active:scale-[0.99]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#146C43]">
                    <Link2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-[#146C43] whitespace-nowrap">
                    Activo · V3
                  </span>
                </div>

                <h2 className="font-display mt-4 text-lg font-bold text-stone-900">
                  5. Identificación de Crías / Madre-Hijo
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-stone-600">
                  Emparejamiento RFID Madre → Cría → Sexo, auto-guardado instantáneo, detección gemelar y PDF.
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="font-mono-tabular text-xs font-semibold text-stone-700">
                  {calfCount > 0
                    ? `${calfCount} ${calfCount === 1 ? 'par registrado' : 'pares registrados'}`
                    : 'Listo para emparejar'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#146C43] group-hover:translate-x-0.5 transition-transform">
                  Entrar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
