import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Download,
  Droplets,
  Edit3,
  FileText,
  Link2,
  Plus,
  RotateCcw,
  Scale,
  Share2,
  Syringe,
  Trash2,
} from 'lucide-react';
import type { CalfExportSortOrder, CalfSessionState } from '../types/calf';
import type {
  InventoryExportSortOrder,
  InventorySessionState,
} from '../types/inventory';
import type { MilkExportSortOrder, MilkSessionState } from '../types/milk';
import type {
  ModuleClosureData,
  TreatmentRecord,
  TreatmentTargetGroup,
  VetSessionState,
} from '../types/vet';
import type { WeightExportSortOrder, WeightSessionState } from '../types/weight';
import {
  calculateCalfStatistics,
  getCalfSexSpeciesLabel,
} from '../utils/calfLogic';
import { generateCalfReportPdf } from '../utils/calfPdfGenerator';
import {
  renderBarChartToDataUrl,
  renderPieChartToDataUrl,
} from '../utils/chartRenderer';
import { calculateInventoryStatistics } from '../utils/inventoryLogic';
import { generateInventoryReportPdf } from '../utils/inventoryPdfGenerator';
import {
  calculateMilkStatistics,
  consolidateMilkRecords,
} from '../utils/milkLogic';
import { generateMilkReportPdf } from '../utils/milkPdfGenerator';
import { generateVeterinaryReportPdf } from '../utils/pdfGenerator';
import {
  LOW_CC_THRESHOLD,
  calculateSessionStatistics,
  formatAnimalIdUI,
  formatDateDisplay,
} from '../utils/vetLogic';
import { calculateWeightStatistics } from '../utils/weightLogic';
import { generateWeightReportPdf } from '../utils/weightPdfGenerator';

export type ClosureActiveModule =
  | 'palpacion'
  | 'inventario'
  | 'pesaje'
  | 'leche'
  | 'crias';

interface ClosureReportScreenProps {
  activeModule: ClosureActiveModule;
  state: VetSessionState;
  inventoryState: InventorySessionState;
  weightState: WeightSessionState;
  milkState: MilkSessionState;
  calfState: CalfSessionState;
  onBackToCorral: () => void;
  onAddTreatment: (treatment: Omit<TreatmentRecord, 'id'>) => void;
  onUpdateTreatment: (id: string, updated: Omit<TreatmentRecord, 'id'>) => void;
  onDeleteTreatment: (id: string) => void;
  onAddRecommendation: (text: string) => void;
  onDeleteRecommendation: (index: number) => void;
  onChangeGeneralNotes: (notes: string) => void;
  onRequestResetModule: () => void;
}

const PALPATION_TARGET_GROUPS: TreatmentTargetGroup[] = [
  'Todo el lote',
  'Animales vacíos',
  'Animales preñados',
  'Baja condición corporal',
];

const GENERAL_TARGET_GROUPS: TreatmentTargetGroup[] = [
  'Todo el lote',
  'Hembras',
  'Machos',
];

const QUICK_RECOMMENDATIONS_BY_MODULE: Record<ClosureActiveModule, string[]> = {
  palpacion: [
    'Bañar todo el ganado para el control de moscas y ectoparásitos.',
    'Desparasitar con levamisol según peso vivo.',
    'Programar IATF con animales vacíos en buena condición corporal.',
    'Reforzar suplementación mineral en vientres con baja condición corporal.',
  ],
  inventario: [
    'Verificar y reponer aretes o dispositivos RFID faltantes en animales S/N.',
    'Separar lotes según categoría etaria para optimizar manejo y pastoreo.',
    'Programar refuerzo de vacunación y control parasitario en el lote inventariado.',
    'Actualizar el libro de potrero con el conteo físico verificado en corral.',
  ],
  pesaje: [
    'Ajustar ración y suplementación mineral en animales por debajo de 250 kg.',
    'Apartar lote cabeza (> 450 kg) para programación de salida o beneficio.',
    'Desparasitar el lote de recría según peso vivo promedio registrado.',
    'Programar próximo control de ganancia diaria de peso (GDP) en 30 días.',
  ],
  leche: [
    'Mantener higiene estricto de pezones (pre-dipping y post-dipping) en ambos ordeños.',
    'Revisar vaciado completo y calibración de pulsadores en la sala de ordeño.',
    'Garantizar agua fresca ad libitum y suplementación energética post-ordeño.',
    'Programar próximo pesaje lechero quincenal para seguimiento de curva de lactancia.',
  ],
  crias: [
    'Desinfectar el ombligo de crías recién nacidas con tintura de yodo al 7% y verificar consumo de calostro.',
    'Colocar arete o microchip definitivo en las crías registradas sin identificación (S/N).',
    'Monitorear de cerca a las madres con parto gemelar para asegurar lactancia y condición corporal.',
    'Programar esquema inicial de desparasitación y vacunación de las crías según edad.',
  ],
};

const DOSE_OPTIONS = Array.from({ length: 20 }, (_, i) => i + 1);

export const ClosureReportScreen: React.FC<ClosureReportScreenProps> = ({
  activeModule,
  state,
  inventoryState,
  weightState,
  milkState,
  calfState,
  onBackToCorral,
  onAddTreatment,
  onUpdateTreatment,
  onDeleteTreatment,
  onAddRecommendation,
  onDeleteRecommendation,
  onChangeGeneralNotes,
  onRequestResetModule,
}) => {
  const { session } = state;

  const activeClosure: ModuleClosureData = useMemo(() => {
    if (activeModule === 'inventario') {
      return (
        inventoryState.closure ?? {
          treatments: [],
          recommendations: [],
          generalNotes: '',
        }
      );
    }
    if (activeModule === 'pesaje') {
      return weightState.closure;
    }
    if (activeModule === 'leche') {
      return milkState.closure;
    }
    if (activeModule === 'crias') {
      return calfState.closure;
    }
    return {
      treatments: state.treatments,
      recommendations: state.recommendations,
      generalNotes: state.generalNotes ?? '',
    };
  }, [
    activeModule,
    calfState.closure,
    inventoryState.closure,
    milkState.closure,
    state.generalNotes,
    state.recommendations,
    state.treatments,
    weightState.closure,
  ]);

  const { treatments, recommendations, generalNotes } = activeClosure;

  const palpationStats = useMemo(
    () => calculateSessionStatistics(state.animals, session.species),
    [state.animals, session.species]
  );

  const inventoryStats = useMemo(
    () => calculateInventoryStatistics(inventoryState.animals, session.species),
    [inventoryState.animals, session.species]
  );

  const weightStats = useMemo(
    () => calculateWeightStatistics(weightState.records),
    [weightState.records]
  );

  const milkConsolidated = useMemo(
    () => consolidateMilkRecords(milkState.entries),
    [milkState.entries]
  );
  const milkStats = useMemo(
    () => calculateMilkStatistics(milkConsolidated),
    [milkConsolidated]
  );

  const calfStats = useMemo(
    () => calculateCalfStatistics(calfState.records),
    [calfState.records]
  );
  const calfFemalePlural = getCalfSexSpeciesLabel('Hembra', session.species, true);
  const calfMalePlural = getCalfSexSpeciesLabel('Macho', session.species, true);

  const chartPreviews = useMemo(() => {
    if (activeModule !== 'palpacion' || typeof document === 'undefined') {
      return { general: '', empty: '', gestation: '' };
    }
    const general = renderPieChartToDataUrl('Distribución General (Preñadas vs. Vacías)', [
      { label: 'Preñadas', value: palpationStats.pregnantCount, color: '#146C43' },
      { label: 'Vacías', value: palpationStats.emptyCount, color: '#D9531E' },
    ]);
    const empty = renderPieChartToDataUrl(
      'Clasificación de Animales Vacíos',
      [
        {
          label: 'CL (Cuerpo Lúteo)',
          value:
            palpationStats.emptyByStructure.find((s) => s.structure === 'CL')?.count ?? 0,
          color: '#0F766E',
        },
        {
          label: 'F10 (Folículo ≥10mm)',
          value:
            palpationStats.emptyByStructure.find((s) => s.structure === 'F10')?.count ??
            0,
          color: '#2563EB',
        },
        {
          label: 'F5 (Folículo ~5mm)',
          value:
            palpationStats.emptyByStructure.find((s) => s.structure === 'F5')?.count ?? 0,
          color: '#D97706',
        },
        {
          label: 'Quiste Ovárico',
          value:
            palpationStats.emptyByStructure.find((s) => s.structure === 'Quiste')
              ?.count ?? 0,
          color: '#DC2626',
        },
      ],
      'Sin animales vacíos'
    );
    const gestation = renderBarChartToDataUrl(
      'Distribución de Preñadas por Mes de Gestación',
      palpationStats.pregnantByMonth.map((m) => ({ label: m.label, value: m.count }))
    );
    return { general, empty, gestation };
  }, [activeModule, palpationStats]);

  const targetGroups: TreatmentTargetGroup[] =
    activeModule === 'palpacion'
      ? PALPATION_TARGET_GROUPS
      : activeModule === 'leche'
        ? ['Todo el lote']
        : GENERAL_TARGET_GROUPS;
  const quickRecommendations = QUICK_RECOMMENDATIONS_BY_MODULE[activeModule];

  // Treatment builder state
  const [product, setProduct] = useState('');
  const [doseCc, setDoseCc] = useState<number>(5);
  const [targetGroup, setTargetGroup] = useState<TreatmentTargetGroup>('Todo el lote');
  const [editingTreatmentId, setEditingTreatmentId] = useState<string | null>(null);
  const [treatmentError, setTreatmentError] = useState('');

  // Recommendation builder state
  const [recText, setRecText] = useState('');

  // Sort order options for PDF exports
  const [inventorySortOrder, setInventorySortOrder] =
    useState<InventoryExportSortOrder>('chip_asc');
  const [weightSortOrder, setWeightSortOrder] = useState<WeightExportSortOrder>('pass');
  const [milkSortOrder, setMilkSortOrder] = useState<MilkExportSortOrder>('pass');
  const [calfSortOrder, setCalfSortOrder] = useState<CalfExportSortOrder>('pass');

  // PDF generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [generatedPdf, setGeneratedPdf] = useState<{
    blob: Blob;
    filename: string;
  } | null>(null);

  const handleAddTreatmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = product.trim();
    if (!clean) {
      setTreatmentError('Escribe el nombre del fármaco o producto.');
      return;
    }
    setTreatmentError('');
    if (editingTreatmentId) {
      onUpdateTreatment(editingTreatmentId, {
        product: clean,
        doseCc,
        targetGroup,
      });
      setEditingTreatmentId(null);
    } else {
      onAddTreatment({
        product: clean,
        doseCc,
        targetGroup,
      });
    }
    setProduct('');
  };

  const handleStartEditTreatment = (item: TreatmentRecord) => {
    setEditingTreatmentId(item.id);
    setProduct(item.product);
    setDoseCc(item.doseCc);
    setTargetGroup(item.targetGroup);
    setTreatmentError('');
  };

  const handleAddRecommendationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = recText.trim();
    if (!clean) return;
    onAddRecommendation(clean);
    setRecText('');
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

  const handleGeneratePdf = async () => {
    setIsGenerating(true);
    setPdfError('');
    try {
      let result: { blob: Blob; filename: string };
      if (activeModule === 'inventario') {
        result = await generateInventoryReportPdf(
          session,
          inventoryState.animals,
          activeClosure,
          inventorySortOrder
        );
      } else if (activeModule === 'pesaje') {
        result = await generateWeightReportPdf(
          session,
          weightState.records,
          activeClosure,
          weightSortOrder
        );
      } else if (activeModule === 'leche') {
        result = await generateMilkReportPdf(
          session,
          milkState.entries,
          activeClosure,
          milkSortOrder
        );
      } else if (activeModule === 'crias') {
        result = await generateCalfReportPdf(
          session,
          calfState.records,
          activeClosure,
          calfSortOrder
        );
      } else {
        result = await generateVeterinaryReportPdf(state);
      }
      setGeneratedPdf(result);
      triggerDownload(result.blob, result.filename);
    } catch (err) {
      console.error(err);
      setPdfError('Ocurrió un error al generar el PDF. Intenta nuevamente.');
    } finally {
      setIsGenerating(false);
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
          title: `Informe ${moduleTitle} - ${session.farmName}`,
          text: `Informe de ${moduleTitle.toLowerCase()} (${session.farmName} · ${formatDateDisplay(session.date)})`,
          files: [file],
        });
      } catch {
        // Usuario canceló compartir
      }
    } else {
      triggerDownload(generatedPdf.blob, generatedPdf.filename);
    }
  };

  const backLabel =
    activeModule === 'inventario'
      ? 'Volver al Inventario'
      : activeModule === 'pesaje'
        ? 'Volver al Pesaje'
        : activeModule === 'leche'
          ? 'Volver al Ordeño'
          : activeModule === 'crias'
            ? 'Volver a Crías'
            : 'Volver al Corral';

  const mobileModuleTitle =
    activeModule === 'inventario'
      ? 'Inventario'
      : activeModule === 'pesaje'
        ? 'Pesaje'
        : activeModule === 'leche'
          ? 'Leche'
          : activeModule === 'crias'
            ? 'Crías'
            : 'Palpación';

  const moduleTitle =
    activeModule === 'inventario'
      ? 'Inventario'
      : activeModule === 'pesaje'
        ? 'Pesaje Corporal'
        : activeModule === 'leche'
          ? 'Pesaje de Leche'
          : activeModule === 'crias'
            ? 'Identificación de Crías'
            : 'Palpación Reproductiva';

  const resetButtonLabel =
    activeModule === 'inventario'
      ? 'Reiniciar Inventario'
      : activeModule === 'pesaje'
        ? 'Reiniciar Pesaje'
        : activeModule === 'leche'
          ? 'Reiniciar Pesaje de Leche'
          : activeModule === 'crias'
            ? 'Reiniciar Identificación de Crías'
            : 'Nueva Jornada / Limpiar Datos';

  return (
    <div className="min-h-screen bg-[#F6F7F4] pb-16 text-[#111815]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2.5 px-4 py-2 sm:px-6 sm:py-2.5">
          <button
            type="button"
            onClick={onBackToCorral}
            className="inline-flex min-h-[42px] sm:min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-stone-100 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Volver</span>
            <span className="hidden sm:inline">{backLabel}</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-sm font-bold text-stone-900 sm:text-base">
              <span className="sm:hidden">Cierre PDF · {mobileModuleTitle}</span>
              <span className="hidden sm:inline">Cierre y Reporte PDF · {moduleTitle}</span>
            </h1>
            <p className="truncate text-xs text-stone-500">
              {session.farmName} · {session.species === 'bufalino' ? 'Bufalino' : 'Bovino'}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4 sm:space-y-6 sm:px-6 sm:py-5">
        {/* =================================================================
            RESUMEN ESPECÍFICO DEL MÓDULO
           ================================================================= */}
        {activeModule === 'palpacion' && (
          <>
            <section className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-900">
                    Resumen de la Jornada
                  </h2>
                  <p className="text-xs text-stone-500">
                    {session.farmName} · {formatDateDisplay(session.date)}
                    {session.lotName ? ` · ${session.lotName}` : ''}
                  </p>
                </div>
                <div className="font-mono-tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
                  <span className="whitespace-nowrap text-stone-900">Total: {palpationStats.total}</span>
                  <span className="whitespace-nowrap text-[#146C43]">
                    Preñadas: {palpationStats.pregnantCount}
                  </span>
                  <span className="whitespace-nowrap text-[#C2410C]">
                    Vacías: {palpationStats.emptyCount}
                  </span>
                </div>
              </div>

              <p className="mt-3.5 rounded-xl bg-emerald-50/70 px-4 py-3 text-sm leading-relaxed text-emerald-950">
                {palpationStats.executiveSummaryText}
              </p>
            </section>

            {/* Indicadores y Gráficas Reproductivas Detalladas */}
            <section className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="mb-4 flex items-center gap-2.5">
                <BarChart3 className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-stone-900">
                  Indicadores y Gráficas Reproductivas
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
                  <p className="text-xs font-semibold text-stone-600">Tasa de Preñez</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-bold text-[#146C43]">
                    {palpationStats.pregnantPct.toFixed(1)}%
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                    {palpationStats.pregnantCount}/{palpationStats.total} · Prom.{' '}
                    {palpationStats.avgGestationMonths.toFixed(1)}m
                  </p>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-600">
                    <Activity className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    <span>Ciclicidad en Vacías</span>
                  </div>
                  <p className="font-mono-tabular mt-1 text-2xl font-bold text-teal-800">
                    {palpationStats.cyclingEmptyPct.toFixed(1)}%
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                    {palpationStats.cyclingEmptyCount} cíclicas (CL/F10) ·{' '}
                    {palpationStats.anestrusEmptyCount} F5/Quiste
                  </p>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
                  <p className="text-xs font-semibold text-stone-600">CC Promedio Lote</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-bold text-stone-900">
                    {palpationStats.avgCCAll.toFixed(1)}
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                    Preñ:{' '}
                    {palpationStats.pregnantCount > 0
                      ? palpationStats.avgCCPregnant.toFixed(1)
                      : '—'}{' '}
                    · Vac:{' '}
                    {palpationStats.emptyCount > 0
                      ? palpationStats.avgCCEmpty.toFixed(1)
                      : '—'}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <AlertTriangle
                      className="h-3.5 w-3.5 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>Baja CC (≤ {LOW_CC_THRESHOLD.toFixed(1)})</span>
                  </div>
                  <p className="font-mono-tabular mt-1 text-2xl font-bold text-amber-800">
                    {palpationStats.lowCCCount}
                  </p>
                  <p className="font-mono-tabular mt-0.5 text-xs text-amber-900">
                    {palpationStats.lowCCPct.toFixed(1)}% del lote requiere atención
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                {chartPreviews.general && (
                  <img
                    src={chartPreviews.general}
                    alt="Gráfica de distribución general preñadas vs vacías"
                    className="w-full rounded-xl border border-stone-200 bg-white"
                  />
                )}
                {chartPreviews.empty && (
                  <img
                    src={chartPreviews.empty}
                    alt="Gráfica de clasificación de animales vacíos"
                    className="w-full rounded-xl border border-stone-200 bg-white"
                  />
                )}
              </div>

              {chartPreviews.gestation && (
                <div className="mt-4">
                  <img
                    src={chartPreviews.gestation}
                    alt="Gráfica de preñadas por mes de gestación"
                    className="w-full rounded-xl border border-stone-200 bg-white"
                  />
                </div>
              )}

              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <h3 className="text-sm font-bold text-amber-950">
                  Listado Destacado: Animales con Baja Condición Corporal (CC ≤{' '}
                  {LOW_CC_THRESHOLD.toFixed(1)})
                </h3>
                {palpationStats.lowCCAnimals.length === 0 ? (
                  <p className="mt-1 text-xs text-stone-600">
                    No se registraron animales con condición corporal ≤{' '}
                    {LOW_CC_THRESHOLD.toFixed(1)} en esta jornada.
                  </p>
                ) : (
                  <ul className="mt-2.5 divide-y divide-amber-200/70">
                    {palpationStats.lowCCAnimals.map((animal) => (
                      <li
                        key={animal.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span className="font-mono-tabular font-bold text-stone-900">
                          {formatAnimalIdUI(animal.idType, animal.idValue)}
                        </span>
                        <span className="text-stone-700">
                          {animal.status === 'prenada'
                            ? `Preñada ${animal.gestationMonths}m`
                            : `Vacía ${animal.structure} (${animal.ovary})`}
                        </span>
                        <span className="font-mono-tabular font-bold text-amber-900">
                          CC {animal.cc.toFixed(1)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </>
        )}

        {activeModule === 'inventario' && (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-900">
                    Resumen de Inventario de Rebaño
                  </h2>
                  <p className="text-xs text-stone-500">
                    {session.farmName} · {formatDateDisplay(session.date)}
                    {session.lotName ? ` · ${session.lotName}` : ''}
                  </p>
                </div>
              </div>
              <div className="font-mono-tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
                <span className="whitespace-nowrap text-stone-900">Total: {inventoryStats.total}</span>
                <span className="whitespace-nowrap text-[#146C43]">
                  Hembras: {inventoryStats.femaleCount} ({inventoryStats.femalePct.toFixed(1)}%)
                </span>
                <span className="whitespace-nowrap text-slate-800">
                  Machos: {inventoryStats.maleCount} ({inventoryStats.malePct.toFixed(1)}%)
                </span>
              </div>
            </div>

            {/* Barra proporcional visual Hembras vs. Machos */}
            <div className="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span className="text-[#146C43]">
                  Hembras: {inventoryStats.femaleCount} ({inventoryStats.femalePct.toFixed(1)}%)
                </span>
                <span className="text-slate-800">
                  Machos: {inventoryStats.maleCount} ({inventoryStats.malePct.toFixed(1)}%)
                </span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-stone-200">
                {inventoryStats.total > 0 && (
                  <>
                    <div
                      className="h-full bg-[#146C43] transition-all"
                      style={{ width: `${inventoryStats.femalePct}%` }}
                    />
                    <div
                      className="h-full bg-slate-800 transition-all"
                      style={{ width: `${inventoryStats.malePct}%` }}
                    />
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {inventoryStats.byCategory.map((cat) => (
                <div
                  key={`${cat.sex}-${cat.stageIndex}`}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                >
                  <p className="text-xs font-semibold text-stone-600">{cat.label}</p>
                  <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-950">
                    {cat.count}
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                    <div
                      className={`h-full rounded-full ${
                        cat.sex === 'hembra' ? 'bg-[#146C43]' : 'bg-slate-800'
                      }`}
                      style={{ width: `${Math.min(100, cat.pct)}%` }}
                    />
                  </div>
                  <p className="font-mono-tabular mt-1 text-xs text-stone-500">
                    {cat.pct.toFixed(1)}%
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeModule === 'pesaje' && (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <Scale className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-900">
                    Resumen de Pesaje Corporal
                  </h2>
                  <p className="text-xs text-stone-500">
                    {session.farmName} · {formatDateDisplay(session.date)}
                    {session.lotName ? ` · ${session.lotName}` : ''}
                  </p>
                </div>
              </div>
              <div className="font-mono-tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
                <span className="whitespace-nowrap text-stone-900">
                  Cabezas: {weightStats.totalCabezas}
                </span>
                <span className="whitespace-nowrap text-[#146C43]">
                  Prom: {weightStats.pesoPromedioKg.toFixed(1)} kg
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-stone-200 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">Cabezas Pesadas</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#146C43]">
                  {weightStats.totalCabezas}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Peso Total</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {weightStats.pesoTotalKg.toFixed(1)} kg
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">Peso Promedio</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#146C43]">
                  {weightStats.pesoPromedioKg.toFixed(1)} kg
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Peso Mínimo</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {weightStats.totalCabezas > 0
                    ? `${weightStats.pesoMinKg.toFixed(1)} kg`
                    : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Peso Máximo</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {weightStats.totalCabezas > 0
                    ? `${weightStats.pesoMaxKg.toFixed(1)} kg`
                    : '—'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-stone-200 p-3.5">
                <h3 className="text-xs font-bold tracking-wide text-stone-700 uppercase">
                  Comparativa por Sexo
                </h3>
                <div className="mt-2.5 space-y-2.5">
                  {weightStats.resumenPorSexo.map((row) => (
                    <div key={row.sex} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-stone-900">
                          {row.sex} ({row.count} · {row.pct.toFixed(1)}%)
                        </span>
                        <span className="font-mono-tabular text-stone-700">
                          {row.totalKg.toFixed(1)} kg · Prom{' '}
                          {row.count > 0 ? `${row.avgKg.toFixed(1)} kg` : '—'}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className={`h-full rounded-full ${
                            row.sex === 'Hembra' ? 'bg-[#146C43]' : 'bg-slate-800'
                          }`}
                          style={{ width: `${Math.min(100, row.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 p-3.5">
                <h3 className="text-xs font-bold tracking-wide text-stone-700 uppercase">
                  Distribución por Rangos de Peso
                </h3>
                <div className="mt-2.5 space-y-2.5">
                  {weightStats.distribucionPorRangos.map((bucket) => (
                    <div key={bucket.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-stone-800">{bucket.label}</span>
                        <span className="font-mono-tabular font-bold text-stone-900">
                          {bucket.count} ({bucket.pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className="h-full rounded-full bg-[#146C43]"
                          style={{ width: `${Math.min(100, bucket.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {activeModule === 'leche' && (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <Droplets className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-900">
                    Resumen Consolidado de Pesaje de Leche
                  </h2>
                  <p className="text-xs text-stone-500">
                    {session.farmName} · {formatDateDisplay(session.date)}
                    {session.lotName ? ` · ${session.lotName}` : ''}
                  </p>
                </div>
              </div>
              <div className="font-mono-tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
                <span className="whitespace-nowrap text-stone-900">
                  {session.species === 'bufalino' ? 'Búfalas' : 'Vacas'}:{' '}
                  {milkStats.totalAnimals}
                </span>
                <span className="whitespace-nowrap text-[#146C43]">
                  Total Día: {milkStats.totalMilkKg.toFixed(1)} kg
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-stone-200 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">
                  {session.species === 'bufalino' ? 'Búfalas' : 'Vacas'} Ordeñadas
                </p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#146C43]">
                  {milkStats.totalAnimals}
                </p>
                <p className="font-mono-tabular text-[11px] text-emerald-800">
                  AM+PM: {milkStats.animalsWithBothShifts} · 1T:{' '}
                  {milkStats.animalsOnlyAm + milkStats.animalsOnlyPm}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">Total Día</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#146C43]">
                  {milkStats.totalMilkKg.toFixed(1)} kg
                </p>
                <p className="font-mono-tabular text-[11px] text-emerald-800">
                  Prom: {milkStats.avgTotalKg.toFixed(1)} kg
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Total AM</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {milkStats.totalAmKg.toFixed(1)} kg
                </p>
                <p className="font-mono-tabular text-[11px] text-stone-500">
                  Prom: {milkStats.avgAmKg.toFixed(1)} kg
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Total PM</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {milkStats.totalPmKg.toFixed(1)} kg
                </p>
                <p className="font-mono-tabular text-[11px] text-stone-500">
                  Prom: {milkStats.avgPmKg.toFixed(1)} kg
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Máxima Día</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {milkStats.totalAnimals > 0
                    ? `${milkStats.maxTotalKg.toFixed(1)} kg`
                    : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">Mínima Día</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {milkStats.totalAnimals > 0
                    ? `${milkStats.minTotalKg.toFixed(1)} kg`
                    : '—'}
                </p>
              </div>
            </div>
          </section>
        )}

        {activeModule === 'crias' && (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <Link2 className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-900">
                    Resumen de Identificación de Crías (Madre-Hijo)
                  </h2>
                  <p className="text-xs text-stone-500">
                    {session.farmName} · {formatDateDisplay(session.date)}
                    {session.lotName ? ` · ${session.lotName}` : ''}
                  </p>
                </div>
              </div>
              <div className="font-mono-tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
                <span className="whitespace-nowrap text-stone-900">Pares: {calfStats.totalPairs}</span>
                <span className="whitespace-nowrap text-[#146C43]">
                  {calfFemalePlural}: {calfStats.femaleCount} ({calfStats.femalePercent.toFixed(1)}%)
                </span>
                <span className="whitespace-nowrap text-slate-800">
                  {calfMalePlural}: {calfStats.maleCount} ({calfStats.malePercent.toFixed(1)}%)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">Total Pares Madre-Hijo</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#146C43]">
                  {calfStats.totalPairs}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">{calfFemalePlural}</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {calfStats.femaleCount}
                </p>
                <p className="font-mono-tabular text-[11px] text-stone-500">
                  {calfStats.femalePercent.toFixed(1)}%
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <p className="text-xs font-semibold text-stone-600">{calfMalePlural}</p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-stone-900">
                  {calfStats.maleCount}
                </p>
                <p className="font-mono-tabular text-[11px] text-stone-500">
                  {calfStats.malePercent.toFixed(1)}%
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <p className="text-xs font-semibold text-amber-900">
                  Madres Únicas y Gemelares
                </p>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-amber-900">
                  {calfStats.uniqueMothers}
                </p>
                <p className="font-mono-tabular text-[11px] text-amber-800">
                  Partos múltiples: {calfStats.twinsCount}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* =================================================================
            BLOQUE COMPARTIDO DE CIERRE (TRATAMIENTOS + RECOMENDACIONES)
           ================================================================= */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          {/* 1. Constructor de Tratamientos Aplicados */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="mb-4 flex items-center gap-2.5">
              <Syringe className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-stone-900">
                Tratamientos Aplicados
              </h2>
            </div>

            <form onSubmit={handleAddTreatmentSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="treatment-product"
                  className="mb-1.5 block text-xs font-semibold text-stone-700"
                >
                  Fármaco / Producto (Vacunas, desparasitantes, vitaminas...)
                </label>
                <input
                  id="treatment-product"
                  type="text"
                  value={product}
                  onChange={(e) => {
                    setProduct(e.target.value);
                    if (treatmentError) setTreatmentError('');
                  }}
                  placeholder="Ej. Ivermectina 1%, Oxitetraciclina, Complejo B..."
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
                {treatmentError && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-red-600">
                    {treatmentError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="treatment-dose"
                  className="mb-1.5 block text-xs font-semibold text-stone-700"
                >
                  Dosis (1cc a 20cc)
                </label>
                <select
                  id="treatment-dose"
                  value={doseCc}
                  onChange={(e) => setDoseCc(Number(e.target.value))}
                  className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-900 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  {DOSE_OPTIONS.map((cc) => (
                    <option key={cc} value={cc}>
                      {cc} cc
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Grupo / Lote Objetivo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {targetGroups.map((group) => (
                    <button
                      key={group}
                      type="button"
                      onClick={() => setTargetGroup(group)}
                      aria-pressed={targetGroup === group}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        targetGroup === group
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {group}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#146C43] bg-emerald-50 px-4 py-2.5 text-sm font-bold text-[#146C43] transition hover:bg-emerald-100"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {editingTreatmentId ? 'Guardar Cambios' : 'Agregar Tratamiento'}
                </button>
                {editingTreatmentId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTreatmentId(null);
                      setProduct('');
                      setTreatmentError('');
                    }}
                    className="min-h-[46px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>

            {treatments.length > 0 ? (
              <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-200 pt-2">
                {treatments.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-stone-900">{item.product}</p>
                      <p className="font-mono-tabular text-xs text-stone-600">
                        {item.doseCc} cc · {item.targetGroup}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditTreatment(item)}
                        aria-label={`Editar tratamiento ${item.product}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTreatment(item.id)}
                        aria-label={`Eliminar tratamiento ${item.product}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-xs text-stone-500">
                Sin tratamientos agregados (si queda vacío no se incluirá en el PDF).
              </p>
            )}
          </section>

          {/* 2. Cuadro de Recomendaciones Técnicas */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="mb-4 flex items-center gap-2.5">
              <FileText className="h-5 w-5 text-[#146C43]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-stone-900">
                Recomendaciones Técnicas
              </h2>
            </div>

            <form onSubmit={handleAddRecommendationSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="recommendation-input"
                  className="mb-1.5 block text-xs font-semibold text-stone-700"
                >
                  Indicación de Manejo
                </label>
                <textarea
                  id="recommendation-input"
                  rows={3}
                  value={recText}
                  onChange={(e) => setRecText(e.target.value)}
                  placeholder="Ej. Bañar todo el ganado para las moscas..."
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-stone-900 bg-stone-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-stone-800"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Añadir Viñeta al Informe
              </button>
            </form>

            {/* Sugerencias rápidas opcionales */}
            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold text-stone-600">
                Sugerencias rápidas (1 toque):
              </p>
              <div className="flex flex-col gap-2">
                {quickRecommendations.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => onAddRecommendation(suggestion)}
                    className="min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-medium text-stone-700 transition hover:border-stone-300 hover:bg-stone-100"
                  >
                    + {suggestion}
                  </button>
                ))}
              </div>
            </div>

            {recommendations.length > 0 && (
              <ul className="mt-5 divide-y divide-stone-100 border-t border-stone-200 pt-2">
                {recommendations.map((rec, index) => (
                  <li
                    key={`${index}-${rec.slice(0, 12)}`}
                    className="flex items-start justify-between gap-3 py-2.5"
                  >
                    <p className="text-sm leading-snug text-stone-800">• {rec}</p>
                    <button
                      type="button"
                      onClick={() => onDeleteRecommendation(index)}
                      aria-label={`Eliminar recomendación ${index + 1}`}
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 3. Observaciones Generales del Lote */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5">
          <label
            htmlFor="general-notes-input"
            className="font-display mb-2 block text-base font-bold text-stone-900"
          >
            Observaciones Generales del Lote
          </label>
          <textarea
            id="general-notes-input"
            rows={3}
            value={generalNotes}
            onChange={(e) => onChangeGeneralNotes(e.target.value)}
            placeholder="Anota condiciones del corral, estado del potrero, disponibilidad de agua/sal o comentarios generales para el propietario..."
            className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#146C43] focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
          <p className="mt-1.5 text-xs text-stone-500">
            Se guarda automáticamente en este módulo y se incluye al final del informe PDF si contiene texto.
          </p>
        </section>

        {/* 4. Botón Principal de Generación PDF */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
          {activeModule === 'inventario' && (
            <div className="mb-4 flex flex-col gap-2.5 border-b border-stone-100 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <span className="text-xs font-bold tracking-wide text-stone-700 uppercase">
                Orden del listado en el PDF
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setInventorySortOrder('chip_asc')}
                  aria-pressed={inventorySortOrder === 'chip_asc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    inventorySortOrder === 'chip_asc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Chip (Ascendente)
                </button>
                <button
                  type="button"
                  onClick={() => setInventorySortOrder('pass')}
                  aria-pressed={inventorySortOrder === 'pass'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    inventorySortOrder === 'pass'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Orden de registro
                </button>
              </div>
            </div>
          )}

          {activeModule === 'pesaje' && (
            <div className="mb-4 flex flex-col gap-2.5 border-b border-stone-100 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <span className="text-xs font-bold tracking-wide text-stone-700 uppercase">
                Orden del listado en el PDF
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setWeightSortOrder('pass')}
                  aria-pressed={weightSortOrder === 'pass'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    weightSortOrder === 'pass'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Orden de pasada
                </button>
                <button
                  type="button"
                  onClick={() => setWeightSortOrder('weight_desc')}
                  aria-pressed={weightSortOrder === 'weight_desc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    weightSortOrder === 'weight_desc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Mayor a menor peso
                </button>
                <button
                  type="button"
                  onClick={() => setWeightSortOrder('chip_asc')}
                  aria-pressed={weightSortOrder === 'chip_asc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    weightSortOrder === 'chip_asc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Chip (Ascendente)
                </button>
              </div>
            </div>
          )}

          {activeModule === 'leche' && (
            <div className="mb-4 flex flex-col gap-2.5 border-b border-stone-100 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <span className="text-xs font-bold tracking-wide text-stone-700 uppercase">
                Orden de la tabla consolidada en PDF
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setMilkSortOrder('pass')}
                  aria-pressed={milkSortOrder === 'pass'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    milkSortOrder === 'pass'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Orden de registro
                </button>
                <button
                  type="button"
                  onClick={() => setMilkSortOrder('total_desc')}
                  aria-pressed={milkSortOrder === 'total_desc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    milkSortOrder === 'total_desc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Mayor a menor producción
                </button>
                <button
                  type="button"
                  onClick={() => setMilkSortOrder('chip_asc')}
                  aria-pressed={milkSortOrder === 'chip_asc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    milkSortOrder === 'chip_asc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Chip (Ascendente)
                </button>
              </div>
            </div>
          )}

          {activeModule === 'crias' && (
            <div className="mb-4 flex flex-col gap-2.5 border-b border-stone-100 pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <span className="text-xs font-bold tracking-wide text-stone-700 uppercase">
                Orden del listado en el PDF
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCalfSortOrder('pass')}
                  aria-pressed={calfSortOrder === 'pass'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    calfSortOrder === 'pass'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Orden de registro
                </button>
                <button
                  type="button"
                  onClick={() => setCalfSortOrder('mother_chip_asc')}
                  aria-pressed={calfSortOrder === 'mother_chip_asc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    calfSortOrder === 'mother_chip_asc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Chip Madre (Asc.)
                </button>
                <button
                  type="button"
                  onClick={() => setCalfSortOrder('calf_chip_asc')}
                  aria-pressed={calfSortOrder === 'calf_chip_asc'}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                    calfSortOrder === 'calf_chip_asc'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  Chip Cría (Asc.)
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900">
                Informe Final · {moduleTitle}
              </h2>
              <p className="mt-0.5 text-xs text-stone-600">
                {activeModule === 'palpacion'
                  ? 'Página 1: Resumen ejecutivo y gráficas · Página 2+: Listados ascendentes, baja CC, tratamientos, recomendaciones y firma.'
                  : activeModule === 'inventario'
                    ? 'Incluye KPIs, gráficas por sexo y categoría etaria, listado detallado, tratamientos, recomendaciones, observaciones y firma.'
                    : activeModule === 'leche'
                      ? 'Incluye KPIs diarios, gráficas AM vs. PM y Top 5, tabla consolidada por animal, cierre veterinario y firma.'
                      : activeModule === 'crias'
                        ? 'Incluye KPIs Madre-Hijo, gráfico proporcional de sexos, tabla de pares, cierre veterinario y firma.'
                        : 'Incluye KPIs de peso, gráficas por sexo y rangos de peso, listado detallado, cierre veterinario y firma.'}
              </p>
            </div>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGeneratePdf}
              className="flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl bg-[#146C43] px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#115937] disabled:opacity-60 sm:px-6 sm:text-base sm:whitespace-nowrap shrink-0"
            >
              <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                {isGenerating ? 'Generando PDF...' : 'Generar y Descargar Informe PDF'}
              </span>
            </button>
          </div>

          {pdfError && (
            <p role="alert" className="mt-3 text-sm font-semibold text-red-600">
              {pdfError}
            </p>
          )}

          {generatedPdf && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#146C43]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-emerald-950">
                    Informe PDF generado correctamente
                  </p>
                  <p className="font-mono-tabular text-xs text-emerald-800">
                    {generatedPdf.filename}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => triggerDownload(generatedPdf.blob, generatedPdf.filename)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Descargar
                </button>
                <button
                  type="button"
                  onClick={handleSharePdf}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-800"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  Compartir WhatsApp
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Botón Reiniciar módulo */}
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onRequestResetModule}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-red-200 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {resetButtonLabel}
          </button>
        </div>
      </main>
    </div>
  );
};
