import { useEffect, useState } from 'react';
import { ActivitySelectorScreen } from './components/ActivitySelectorScreen';
import { ClosureReportScreen } from './components/ClosureReportScreen';
import { CorralModeScreen } from './components/CorralModeScreen';
import { InventoryScreen } from './components/InventoryScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ResetSessionModal } from './components/ResetSessionModal';
import { SessionSetupScreen } from './components/SessionSetupScreen';
import type {
  InventoryRecord,
  InventorySessionState,
  InventorySex,
  InventoryStageIndex,
} from './types/inventory';
import type {
  AnimalRecord,
  SessionInfo,
  TreatmentRecord,
  VetSessionState,
} from './types/vet';
import {
  clearInventoryState,
  loadInventoryState,
  saveInventoryState,
} from './utils/inventoryStorage';
import {
  clearSessionState,
  loadSessionState,
  saveSessionState,
} from './utils/storage';

type ActiveScreen = 'setup' | 'selector' | 'corral' | 'report' | 'inventory';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [state, setState] = useState<VetSessionState>(() => loadSessionState());
  const [inventoryState, setInventoryState] = useState<InventorySessionState>(() =>
    loadInventoryState(state.session.species)
  );
  const [screen, setScreen] = useState<ActiveScreen>(() => {
    const initial = loadSessionState();
    if (!initial.session.started) return 'setup';
    if (initial.session.activeModule === 'palpacion') return 'corral';
    if (initial.session.activeModule === 'inventario') return 'inventory';
    return 'selector';
  });
  const [resetModalOpen, setResetModalOpen] = useState(false);

  // Persistencia automática en localStorage tras cada acción (V1 Palpación)
  useEffect(() => {
    saveSessionState(state);
  }, [state]);

  // Persistencia independiente en localStorage para V2 Inventario
  useEffect(() => {
    saveInventoryState(inventoryState);
  }, [inventoryState]);

  // Reiniciar scroll al cambiar de pantalla para evitar cortes bajo el header fijo
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const handleStartSession = (updatedSession: SessionInfo) => {
    setState((prev) => ({
      ...prev,
      session: { ...updatedSession, started: true },
    }));
    setScreen('selector');
  };

  const handleOpenActivitySelector = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: undefined },
    }));
    setScreen('selector');
  };

  const handleSelectPalpation = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: 'palpacion' },
    }));
    setScreen('corral');
  };

  const handleSelectInventory = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: 'inventario' },
    }));
    setScreen('inventory');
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

  // Handlers aislados de V2 Inventario (nunca alteran vetpro_lite_active_session_v1)
  const handleSaveInventoryAnimal = (
    payload: Omit<InventoryRecord, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    setInventoryState((prev) => {
      if (existingId) {
        return {
          ...prev,
          animals: prev.animals.map((a) =>
            a.id === existingId ? { ...a, ...payload } : a
          ),
        };
      }
      const nextAnimal: InventoryRecord = {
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

  const handleDeleteInventoryAnimal = (id: string) => {
    setInventoryState((prev) => ({
      ...prev,
      animals: prev.animals.filter((a) => a.id !== id),
    }));
  };

  const handleToggleInventorySound = () => {
    setInventoryState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        soundEnabled: !prev.settings.soundEnabled,
      },
    }));
  };

  const handleSetInventoryBurstMode = (
    enabled: boolean,
    lockTemplate?: { sex: InventorySex; stageIndex: InventoryStageIndex }
  ) => {
    setInventoryState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        burstMode: enabled,
        lockedSex: lockTemplate ? lockTemplate.sex : prev.settings.lockedSex,
        lockedStageIndex: lockTemplate
          ? lockTemplate.stageIndex
          : prev.settings.lockedStageIndex,
      },
    }));
  };

  const handleResetInventory = () => {
    const fresh = clearInventoryState();
    setInventoryState(fresh);
  };

  return (
    <>
      {screen === 'setup' && (
        <SessionSetupScreen
          session={state.session}
          onStartSession={handleStartSession}
        />
      )}

      {screen === 'selector' && (
        <ActivitySelectorScreen
          session={state.session}
          palpationCount={state.animals.length}
          inventoryCount={inventoryState.animals.length}
          onEditSessionSetup={() => setScreen('setup')}
          onSelectPalpation={handleSelectPalpation}
          onSelectInventory={handleSelectInventory}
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
          onOpenActivitySelector={handleOpenActivitySelector}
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

      {screen === 'inventory' && (
        <InventoryScreen
          session={state.session}
          inventoryState={inventoryState}
          onOpenActivitySelector={handleOpenActivitySelector}
          onToggleSound={handleToggleInventorySound}
          onSetBurstMode={handleSetInventoryBurstMode}
          onSaveAnimal={handleSaveInventoryAnimal}
          onDeleteAnimal={handleDeleteInventoryAnimal}
          onResetInventory={handleResetInventory}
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
