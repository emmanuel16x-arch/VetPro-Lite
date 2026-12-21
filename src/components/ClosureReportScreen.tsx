import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Syringe,
  Trash2,
} from 'lucide-react';
import type { TreatmentRecord, TreatmentTargetGroup, VetSessionState } from '../types/vet';
import {
  renderBarChartToDataUrl,
  renderPieChartToDataUrl,
} from '../utils/chartRenderer';
import { generateVeterinaryReportPdf } from '../utils/pdfGenerator';
import {
  LOW_CC_THRESHOLD,
  calculateSessionStatistics,
  formatAnimalIdUI,
  formatDateDisplay,
} from '../utils/vetLogic';

interface ClosureReportScreenProps {
  state: VetSessionState;
  onBackToCorral: () => void;
  onAddTreatment: (treatment: Omit<TreatmentRecord, 'id'>) => void;
  onUpdateTreatment: (id: string, updated: Omit<TreatmentRecord, 'id'>) => void;
  onDeleteTreatment: (id: string) => void;
  onAddRecommendation: (text: string) => void;
  onDeleteRecommendation: (index: number) => void;
  onRequestResetSession: () => void;
}

const TARGET_GROUPS: TreatmentTargetGroup[] = [
  'Todo el lote',
  'Animales vacíos',
  'Animales preñados',
  'Baja condición corporal',
];

const QUICK_RECOMMENDATIONS = [
  'Bañar todo el ganado para el control de moscas y ectoparásitos.',
  'Desparasitar con levamisol según peso vivo.',
  'Programar IATF con animales vacíos en buena condición corporal.',
  'Reforzar suplementación mineral en vientres con baja condición corporal.',
];

const DOSE_OPTIONS = Array.from({ length: 20 }, (_, i) => i + 1);

export const ClosureReportScreen: React.FC<ClosureReportScreenProps> = ({
  state,
  onBackToCorral,
  onAddTreatment,
  onUpdateTreatment,
  onDeleteTreatment,
  onAddRecommendation,
  onDeleteRecommendation,
  onRequestResetSession,
}) => {
  const { session, animals, treatments, recommendations } = state;
  const stats = useMemo(
    () => calculateSessionStatistics(animals, session.species),
    [animals, session.species]
  );

  const chartPreviews = useMemo(() => {
    if (typeof document === 'undefined') {
      return { general: '', empty: '', gestation: '' };
    }
    const general = renderPieChartToDataUrl('Distribución General (Preñadas vs. Vacías)', [
      { label: 'Preñadas', value: stats.pregnantCount, color: '#146C43' },
      { label: 'Vacías', value: stats.emptyCount, color: '#D9531E' },
    ]);
    const empty = renderPieChartToDataUrl(
      'Clasificación de Animales Vacíos',
      [
        {
          label: 'CL (Cuerpo Lúteo)',
          value: stats.emptyByStructure.find((s) => s.structure === 'CL')?.count ?? 0,
          color: '#0F766E',
        },
        {
          label: 'F10 (Folículo ≥10mm)',
          value: stats.emptyByStructure.find((s) => s.structure === 'F10')?.count ?? 0,
          color: '#2563EB',
        },
        {
          label: 'F5 (Folículo ~5mm)',
          value: stats.emptyByStructure.find((s) => s.structure === 'F5')?.count ?? 0,
          color: '#D97706',
        },
        {
          label: 'Quiste Ovárico',
          value: stats.emptyByStructure.find((s) => s.structure === 'Quiste')?.count ?? 0,
          color: '#DC2626',
        },
      ],
      'Sin animales vacíos'
    );
    const gestation = renderBarChartToDataUrl(
      'Distribución de Preñadas por Mes de Gestación',
      stats.pregnantByMonth.map((m) => ({ label: m.label, value: m.count }))
    );
    return { general, empty, gestation };
  }, [stats]);

  // Treatment builder state
  const [product, setProduct] = useState('');
  const [doseCc, setDoseCc] = useState<number>(5);
  const [targetGroup, setTargetGroup] = useState<TreatmentTargetGroup>('Todo el lote');
  const [editingTreatmentId, setEditingTreatmentId] = useState<string | null>(null);
  const [treatmentError, setTreatmentError] = useState('');

  // Recommendation builder state
  const [recText, setRecText] = useState('');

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
      const result = await generateVeterinaryReportPdf(state);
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
          title: `Informe Reproductivo - ${session.farmName}`,
          text: `Informe de palpación (${session.farmName} · ${formatDateDisplay(session.date)})`,
          files: [file],
        });
      } catch {
        // Usuario canceló compartir
      }
    } else {
      triggerDownload(generatedPdf.blob, generatedPdf.filename);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F4] pb-16 text-[#111815]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={onBackToCorral}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver al Corral</span>
          </button>

          <div className="min-w-0 text-right">
            <h1 className="font-display truncate text-base font-bold text-stone-900">
              Cierre y Reporte PDF
            </h1>
            <p className="truncate text-xs text-stone-500">
              {session.farmName} · {session.species === 'bufalino' ? 'Bufalino' : 'Bovino'}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:px-6">
        {/* Resumen Rápido de Resultados */}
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
            <div className="font-mono-tabular flex items-center gap-4 text-sm font-bold">
              <span className="text-stone-900">Total: {stats.total}</span>
              <span className="text-[#146C43]">Preñadas: {stats.pregnantCount}</span>
              <span className="text-[#C2410C]">Vacías: {stats.emptyCount}</span>
            </div>
          </div>

          <p className="mt-3.5 rounded-xl bg-emerald-50/70 px-4 py-3 text-sm leading-relaxed text-emerald-950">
            {stats.executiveSummaryText}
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
                {stats.pregnantPct.toFixed(1)}%
              </p>
              <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                {stats.pregnantCount}/{stats.total} · Prom. {stats.avgGestationMonths.toFixed(1)}m
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-600">
                <Activity className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span>Ciclicidad en Vacías</span>
              </div>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-teal-800">
                {stats.cyclingEmptyPct.toFixed(1)}%
              </p>
              <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                {stats.cyclingEmptyCount} cíclicas (CL/F10) · {stats.anestrusEmptyCount} F5/Quiste
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <p className="text-xs font-semibold text-stone-600">CC Promedio Lote</p>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-stone-900">
                {stats.avgCCAll.toFixed(1)}
              </p>
              <p className="font-mono-tabular mt-0.5 text-xs text-stone-600">
                Preñ: {stats.pregnantCount > 0 ? stats.avgCCPregnant.toFixed(1) : '—'} · Vac:{' '}
                {stats.emptyCount > 0 ? stats.avgCCEmpty.toFixed(1) : '—'}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                <span>Baja CC (≤ {LOW_CC_THRESHOLD.toFixed(1)})</span>
              </div>
              <p className="font-mono-tabular mt-1 text-2xl font-bold text-amber-800">
                {stats.lowCCCount}
              </p>
              <p className="font-mono-tabular mt-0.5 text-xs text-amber-900">
                {stats.lowCCPct.toFixed(1)}% del lote requiere atención
              </p>
            </div>
          </div>

          {/* Gráficas offline renderizadas */}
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

          {/* Listado destacado de animales con Baja CC */}
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <h3 className="text-sm font-bold text-amber-950">
              Listado Destacado: Animales con Baja Condición Corporal (CC ≤{' '}
              {LOW_CC_THRESHOLD.toFixed(1)})
            </h3>
            {stats.lowCCAnimals.length === 0 ? (
              <p className="mt-1 text-xs text-stone-600">
                No se registraron animales con condición corporal ≤{' '}
                {LOW_CC_THRESHOLD.toFixed(1)} en esta jornada.
              </p>
            ) : (
              <ul className="mt-2.5 divide-y divide-amber-200/70">
                {stats.lowCCAnimals.map((animal) => (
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
                  Fármaco / Producto
                </label>
                <input
                  id="treatment-product"
                  type="text"
                  value={product}
                  onChange={(e) => {
                    setProduct(e.target.value);
                    if (treatmentError) setTreatmentError('');
                  }}
                  placeholder="Ej. Ivermectina 1%, Oxitetraciclina, GnRH..."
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
                <div className="flex items-center gap-2">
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
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Grupo / Lote Objetivo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {TARGET_GROUPS.map((group) => (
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
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-stone-600">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                Sugerencias rápidas (1 toque):
              </p>
              <div className="flex flex-col gap-2">
                {QUICK_RECOMMENDATIONS.map((suggestion) => (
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

        {/* 3. Botón Principal de Generación PDF */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900">
                Documento Final (2 Bloques · Offline)
              </h2>
              <p className="mt-0.5 text-xs text-stone-600">
                Página 1: Resumen ejecutivo y gráficas · Página 2+: Listados ascendentes,
                tratamientos, recomendaciones y firma.
              </p>
            </div>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGeneratePdf}
              className="flex min-h-[54px] items-center justify-center gap-2.5 rounded-xl bg-[#146C43] px-6 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#115937] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="h-5 w-5" aria-hidden="true" />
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

        {/* Botón Nueva Jornada / Limpiar Datos */}
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onRequestResetSession}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-red-200 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Nueva Jornada / Limpiar Datos
          </button>
        </div>
      </main>
    </div>
  );
};
