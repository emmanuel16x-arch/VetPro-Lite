import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ResetSessionModalProps {
  isOpen: boolean;
  animalCount: number;
  farmName: string;
  onClose: () => void;
  onConfirmReset: () => void;
}

export const ResetSessionModal: React.FC<ResetSessionModalProps> = ({
  isOpen,
  animalCount,
  farmName,
  onClose,
  onConfirmReset,
}) => {
  const [step, setStep] = useState<1 | 2>(1);

  if (!isOpen) return null;

  const handleClose = () => {
    setStep(1);
    onClose();
  };

  const handleFinalConfirm = () => {
    setStep(1);
    onConfirmReset();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h3 id="reset-modal-title" className="text-lg font-bold text-stone-900">
                {step === 1
                  ? '¿Iniciar Nueva Jornada?'
                  : 'Confirmación Final de Borrado'}
              </h3>
              <p className="text-xs font-medium text-stone-500">
                {farmName ? `Finca: ${farmName}` : 'Jornada actual'} ·{' '}
                <span className="font-mono-tabular">{animalCount}</span> registros
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === 1 ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm leading-relaxed text-stone-700">
              Esta acción eliminará permanentemente los{' '}
              <strong className="font-mono-tabular">{animalCount}</strong> animales
              registrados, los tratamientos y las recomendaciones de{' '}
              <strong>Palpación Reproductiva</strong>. Los datos de{' '}
              <strong>Inventario</strong> permanecerán intactos.
            </p>
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
              Asegúrate de haber descargado el informe PDF antes de limpiar los datos.
            </p>
            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                Continuar para limpiar
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <p className="text-sm font-medium leading-relaxed text-red-900">
              Segunda confirmación requerida: todos los datos locales de esta jornada se
              borrarán de forma irreversible. ¿Deseas continuar?
            </p>
            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                Volver atrás
              </button>
              <button
                type="button"
                onClick={handleFinalConfirm}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Sí, borrar todo y reiniciar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
