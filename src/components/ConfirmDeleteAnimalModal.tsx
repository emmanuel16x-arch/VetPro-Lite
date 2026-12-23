import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmDeleteAnimalModalProps {
  isOpen: boolean;
  animalIdLabel: string;
  animalSummary: string;
  moduleLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDeleteAnimalModal: React.FC<ConfirmDeleteAnimalModalProps> = ({
  isOpen,
  animalIdLabel,
  animalSummary,
  moduleLabel,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-animal-title"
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
                id="confirm-delete-animal-title"
                className="text-lg font-bold text-stone-900"
              >
                ¿Eliminar este registro?
              </h3>
              <p className="text-xs font-medium text-stone-500">{moduleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar confirmación de borrado"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
          <p className="font-mono-tabular text-base font-bold text-stone-900">
            {animalIdLabel}
          </p>
          <p className="mt-0.5 text-sm font-medium text-stone-700">{animalSummary}</p>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-stone-600">
          Esta acción quitará el registro de la lista local actual y no se puede deshacer.
        </p>

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-800"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Sí, eliminar registro
          </button>
        </div>
      </div>
    </div>
  );
};
