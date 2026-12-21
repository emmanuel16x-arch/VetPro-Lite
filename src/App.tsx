import { useEffect, useState } from 'react';
import { ClosureReportScreen } from './components/ClosureReportScreen';
import { CorralModeScreen } from './components/CorralModeScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ResetSessionModal } from './components/ResetSessionModal';
import { SessionSetupScreen } from './components/SessionSetupScreen';
import type {
  AnimalRecord,
  SessionInfo,
  TreatmentRecord,
  VetSessionState,
} from './types/vet';
import {
  clearSessionState,
  loadSessionState,
  saveSessionState,
} from './utils/storage';

type ActiveScreen = 'setup' | 'corral' | 'report';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [state, setState] = useState<VetSessionState>(() => loadSessionState());
  const [screen, setScreen] = useState<ActiveScreen>(() => {
    const initial = loadSessionState();
    return initial.session.started ? 'corral' : 'setup';
  });
  const [resetModalOpen, setResetModalOpen] = useState(false);

  // Persistencia automática en localStorage tras cada acción
  useEffect(() => {
    saveSessionState(state);
  }, [state]);

  // Reiniciar scroll al cambiar de pantalla para evitar cortes bajo el header fijo
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const handleStartSession = (updatedSession: SessionInfo) => {
    setState((prev) => ({
      ...prev,
      session: { ...updatedSession, started: true },
    }));
    setScreen('corral');
  };

  const handleSaveAnimal = (
    payload: Omit<AnimalRecord, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    setState((prev) => {
      if (existingId) {
        return {
          ...prev,
          animals: prev.animals.map((a) =>
            a.id === existingId ? { ...a, ...payload } : a
          ),
        };
      }
      const nextAnimal: AnimalRecord = {
        ...payload,
        id: generateId(),
        createdAt: Date.now(),
      };
      return {
        ...prev,
        animals: [...prev.animals, nextAnimal],
      };
    });
  };

  const handleDeleteAnimal = (id: string) => {
    setState((prev) => ({
      ...prev,
      animals: prev.animals.filter((a) => a.id !== id),
    }));
  };

  const handleToggleSound = () => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        soundEnabled: !prev.settings.soundEnabled,
      },
    }));
  };

  const handleToggleAutoAdvance = () => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        autoAdvance: !prev.settings.autoAdvance,
      },
    }));
  };

  const handleAddTreatment = (treatment: Omit<TreatmentRecord, 'id'>) => {
    setState((prev) => ({
      ...prev,
      treatments: [
        ...prev.treatments,
        {
          ...treatment,
          id: generateId(),
        },
      ],
    }));
  };

  const handleUpdateTreatment = (id: string, updated: Omit<TreatmentRecord, 'id'>) => {
    setState((prev) => ({
      ...prev,
      treatments: prev.treatments.map((t) => (t.id === id ? { ...t, ...updated } : t)),
    }));
  };

  const handleDeleteTreatment = (id: string) => {
    setState((prev) => ({
      ...prev,
      treatments: prev.treatments.filter((t) => t.id !== id),
    }));
  };

  const handleAddRecommendation = (text: string) => {
    setState((prev) => ({
      ...prev,
      recommendations: [...prev.recommendations, text],
    }));
  };

  const handleDeleteRecommendation = (index: number) => {
    setState((prev) => ({
      ...prev,
      recommendations: prev.recommendations.filter((_, idx) => idx !== index),
    }));
  };

  const handleConfirmResetSession = () => {
    const fresh = clearSessionState();
    setState(fresh);
    setResetModalOpen(false);
    setScreen('setup');
  };

  return (
    <>
      {screen === 'setup' && (
        <SessionSetupScreen
          session={state.session}
          onStartSession={handleStartSession}
        />
      )}

      {screen === 'corral' && (
        <CorralModeScreen
          session={state.session}
          animals={state.animals}
          soundEnabled={state.settings.soundEnabled}
          autoAdvance={state.settings.autoAdvance}
          onToggleSound={handleToggleSound}
          onToggleAutoAdvance={handleToggleAutoAdvance}
          onSaveAnimal={handleSaveAnimal}
          onDeleteAnimal={handleDeleteAnimal}
          onGoToReport={() => setScreen('report')}
          onEditSessionSetup={() => setScreen('setup')}
          onRequestResetSession={() => setResetModalOpen(true)}
        />
      )}

      {screen === 'report' && (
        <ClosureReportScreen
          state={state}
          onBackToCorral={() => setScreen('corral')}
          onAddTreatment={handleAddTreatment}
          onUpdateTreatment={handleUpdateTreatment}
          onDeleteTreatment={handleDeleteTreatment}
          onAddRecommendation={handleAddRecommendation}
          onDeleteRecommendation={handleDeleteRecommendation}
          onRequestResetSession={() => setResetModalOpen(true)}
        />
      )}

      <ResetSessionModal
        isOpen={resetModalOpen}
        animalCount={state.animals.length}
        farmName={state.session.farmName}
        onClose={() => setResetModalOpen(false)}
        onConfirmReset={handleConfirmResetSession}
      />

      <OfflineIndicator />
    </>
  );
}
