import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ResetMilkModalProps {
  isOpen: boolean;
  entryCount: number;
  onClose: () => void;
  onConfirmReset: () => void;
}

export const ResetMilkModal: React.FC<ResetMilkModalProps> = ({
  isOpen,
  entryCount,
  onClose,
  onConfirmReset,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-milk-modal-title"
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
                id="reset-milk-modal-title"
                className="text-lg font-bold text-stone-900"
              >
                ¿Reiniciar Pesaje de Leche?
              </h3>
              <p className="text-xs font-medium text-stone-500">
                <span className="font-mono-tabular">{entryCount}</span> registros AM/PM
                guardados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar confirmación de pesaje de leche"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-stone-700">
          Se eliminarán únicamente los{' '}
          <strong className="font-mono-tabular">{entryCount}</strong> registros de ordeño
          (AM y PM), tratamientos y observaciones del módulo de{' '}
          <strong>Pesaje de Leche</strong>. Los datos de Palpación, Inventario y Pesaje
          Corporal permanecerán intactos.
        </p>

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmReset}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Sí, reiniciar leche
          </button>
        </div>
      </div>
    </div>
  );
};
