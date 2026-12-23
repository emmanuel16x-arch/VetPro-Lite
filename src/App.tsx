import { useEffect, useState } from 'react';
import { ActivitySelectorScreen } from './components/ActivitySelectorScreen';
import { CalfScreen } from './components/CalfScreen';
import {
  type ClosureActiveModule,
  ClosureReportScreen,
} from './components/ClosureReportScreen';
import { CorralModeScreen } from './components/CorralModeScreen';
import { InventoryScreen } from './components/InventoryScreen';
import { MilkScreen } from './components/MilkScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ResetCalfModal } from './components/ResetCalfModal';
import { ResetInventoryModal } from './components/ResetInventoryModal';
import { ResetMilkModal } from './components/ResetMilkModal';
import { ResetSessionModal } from './components/ResetSessionModal';
import { ResetWeightModal } from './components/ResetWeightModal';
import { SessionSetupScreen } from './components/SessionSetupScreen';
import { WeightScreen } from './components/WeightScreen';
import type { CalfRecord, CalfSessionState } from './types/calf';
import type {
  InventoryRecord,
  InventorySessionState,
  InventorySex,
  InventoryStageIndex,
} from './types/inventory';
import type { MilkEntry, MilkSessionState, MilkShift } from './types/milk';
import type {
  AnimalRecord,
  ModuleClosureData,
  SessionInfo,
  TreatmentRecord,
  VetSessionState,
} from './types/vet';
import type { WeightRecord, WeightSessionState, WeightSex } from './types/weight';
import {
  clearCalfState,
  loadCalfState,
  saveCalfState,
} from './utils/calfStorage';
import { refreshInventoryLabelsForSpecies } from './utils/inventoryLogic';
import {
  clearInventoryState,
  loadInventoryState,
  saveInventoryState,
} from './utils/inventoryStorage';
import { upsertMilkEntry } from './utils/milkLogic';
import {
  clearMilkState,
  loadMilkState,
  saveMilkState,
} from './utils/milkStorage';
import { preloadVetSignature } from './utils/pdfSignature';
import {
  clearSessionState,
  loadSessionState,
  saveSessionState,
} from './utils/storage';
import { recalculateAnimalsForSession } from './utils/vetLogic';
import {
  clearWeightState,
  loadWeightState,
  saveWeightState,
} from './utils/weightStorage';

export type ActiveScreen =
  | 'setup'
  | 'selector'
  | 'corral'
  | 'inventory'
  | 'weight'
  | 'milk'
  | 'calf'
  | 'report';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function emptyClosure(): ModuleClosureData {
  return { treatments: [], recommendations: [], generalNotes: '' };
}

export default function App() {
  const [state, setState] = useState<VetSessionState>(() => loadSessionState());
  const [inventoryState, setInventoryState] = useState<InventorySessionState>(() =>
    loadInventoryState(state.session.species)
  );
  const [weightState, setWeightState] = useState<WeightSessionState>(() =>
    loadWeightState()
  );
  const [milkState, setMilkState] = useState<MilkSessionState>(() => loadMilkState());
  const [calfState, setCalfState] = useState<CalfSessionState>(() => loadCalfState());

  const [reportModule, setReportModule] = useState<ClosureActiveModule>(() => {
    const initial = loadSessionState();
    if (initial.session.activeModule === 'inventario') return 'inventario';
    if (initial.session.activeModule === 'pesaje') return 'pesaje';
    if (initial.session.activeModule === 'leche') return 'leche';
    if (initial.session.activeModule === 'crias') return 'crias';
    return 'palpacion';
  });

  const [screen, setScreen] = useState<ActiveScreen>(() => {
    const initial = loadSessionState();
    if (!initial.session.started) return 'setup';
    if (initial.session.activeModule === 'palpacion') return 'corral';
    if (initial.session.activeModule === 'inventario') return 'inventory';
    if (initial.session.activeModule === 'pesaje') return 'weight';
    if (initial.session.activeModule === 'leche') return 'milk';
    if (initial.session.activeModule === 'crias') return 'calf';
    return 'selector';
  });

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetInventoryModalOpen, setResetInventoryModalOpen] = useState(false);
  const [resetWeightModalOpen, setResetWeightModalOpen] = useState(false);
  const [resetMilkModalOpen, setResetMilkModalOpen] = useState(false);
  const [resetCalfModalOpen, setResetCalfModalOpen] = useState(false);

  // Precarga en memoria de firma oficial para generación PDF 100% offline
  useEffect(() => {
    void preloadVetSignature();
  }, []);

  // Persistencia automática en localStorage tras cada acción (V1 Palpación)
  useEffect(() => {
    saveSessionState(state);
  }, [state]);

  // Persistencia independiente en localStorage para V2 Inventario
  useEffect(() => {
    saveInventoryState(inventoryState);
  }, [inventoryState]);

  // Persistencia independiente en localStorage para V2 Pesaje Corporal
  useEffect(() => {
    saveWeightState(weightState);
  }, [weightState]);

  // Persistencia independiente en localStorage para V3 Pesaje de Leche
  useEffect(() => {
    saveMilkState(milkState);
  }, [milkState]);

  // Persistencia independiente en localStorage para V3 Identificación de Crías
  useEffect(() => {
    saveCalfState(calfState);
  }, [calfState]);

  // Reiniciar scroll al cambiar de pantalla para evitar cortes bajo el header fijo
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const handleStartSession = (updatedSession: SessionInfo) => {
    setState((prev) => {
      const needsFppRecalc =
        prev.animals.length > 0 &&
        (prev.session.species !== updatedSession.species ||
          prev.session.date !== updatedSession.date);
      return {
        ...prev,
        session: { ...updatedSession, started: true },
        animals: needsFppRecalc
          ? recalculateAnimalsForSession(
              prev.animals,
              updatedSession.date,
              updatedSession.species
            )
          : prev.animals,
      };
    });
    setInventoryState((prev) => {
      if (prev.animals.length === 0) return prev;
      return {
        ...prev,
        animals: refreshInventoryLabelsForSpecies(
          prev.animals,
          updatedSession.species
        ),
      };
    });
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
    setReportModule('palpacion');
    setScreen('corral');
  };

  const handleSelectInventory = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: 'inventario' },
    }));
    setReportModule('inventario');
    setScreen('inventory');
  };

  const handleSelectWeight = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: 'pesaje' },
    }));
    setReportModule('pesaje');
    setScreen('weight');
  };

  const handleSelectMilk = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: 'leche' },
    }));
    setReportModule('leche');
    setScreen('milk');
  };

  const handleSelectCalf = () => {
    setState((prev) => ({
      ...prev,
      session: { ...prev.session, activeModule: 'crias' },
    }));
    setReportModule('crias');
    setScreen('calf');
  };

  // =========================================================================
  // HANDLERS V1 PALPACIÓN (vetpro_lite_active_session_v1)
  // =========================================================================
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

  const handleConfirmResetSession = () => {
    const fresh = clearSessionState();
    setState(fresh);
    setResetModalOpen(false);
    setScreen('setup');
  };

  // =========================================================================
  // HANDLERS V2 INVENTARIO (vetpro_lite_inventory_session_v2)
  // =========================================================================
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

  // =========================================================================
  // HANDLERS V2 PESAJE CORPORAL (vetpro_lite_weight_session_v2)
  // =========================================================================
  const handleSaveWeightRecord = (
    payload: Omit<WeightRecord, 'id' | 'timestamp'>,
    existingId?: string
  ) => {
    setWeightState((prev) => {
      if (existingId) {
        return {
          ...prev,
          records: prev.records.map((r) =>
            r.id === existingId ? { ...r, ...payload } : r
          ),
        };
      }
      const nextRecord: WeightRecord = {
        ...payload,
        id: generateId(),
        timestamp: Date.now(),
      };
      return {
        ...prev,
        records: [...prev.records, nextRecord],
      };
    });
  };

  const handleDeleteWeightRecord = (id: string) => {
    setWeightState((prev) => ({
      ...prev,
      records: prev.records.filter((r) => r.id !== id),
    }));
  };

  const handleToggleWeightSound = () => {
    setWeightState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        soundEnabled: !prev.settings.soundEnabled,
      },
    }));
  };

  const handleSetWeightFixedMode = (enabled: boolean, lockSex?: WeightSex) => {
    setWeightState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        fixedMode: enabled,
        lockedSex: lockSex ?? prev.settings.lockedSex,
      },
    }));
  };

  const handleResetWeight = () => {
    const fresh = clearWeightState();
    setWeightState(fresh);
  };

  // =========================================================================
  // HANDLERS V3 PESAJE DE LECHE (vetpro_lite_milk_session_v3)
  // =========================================================================
  const handleChangeMilkShift = (shift: MilkShift) => {
    setMilkState((prev) => ({
      ...prev,
      activeShift: shift,
    }));
  };

  const handleToggleMilkSound = () => {
    setMilkState((prev) => ({
      ...prev,
      soundEnabled: !(prev.soundEnabled ?? true),
    }));
  };

  const handleSaveMilkEntry = (
    payload: Omit<MilkEntry, 'id' | 'timestamp'>,
    existingId?: string
  ) => {
    setMilkState((prev) => {
      const nextEntry: MilkEntry = {
        ...payload,
        id: existingId ?? generateId(),
        timestamp: new Date().toISOString(),
      };
      return {
        ...prev,
        entries: upsertMilkEntry(prev.entries, nextEntry, existingId),
      };
    });
  };

  const handleDeleteMilkEntry = (id: string) => {
    setMilkState((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => e.id !== id),
    }));
  };

  const handleResetMilk = () => {
    const fresh = clearMilkState();
    setMilkState(fresh);
  };

  // =========================================================================
  // HANDLERS V3 IDENTIFICACIÓN DE CRÍAS (vetpro_lite_calf_session_v3)
  // =========================================================================
  const handleToggleCalfAutoSave = () => {
    setCalfState((prev) => ({
      ...prev,
      autoSave: !prev.autoSave,
    }));
  };

  const handleToggleCalfSound = () => {
    setCalfState((prev) => ({
      ...prev,
      soundEnabled: !(prev.soundEnabled ?? true),
    }));
  };

  const handleSaveCalfRecord = (
    payload: Omit<CalfRecord, 'id' | 'timestamp'>,
    existingId?: string
  ) => {
    setCalfState((prev) => {
      if (existingId) {
        return {
          ...prev,
          records: prev.records.map((r) =>
            r.id === existingId ? { ...r, ...payload } : r
          ),
        };
      }
      const nextRecord: CalfRecord = {
        ...payload,
        id: generateId(),
        timestamp: new Date().toISOString(),
      };
      return {
        ...prev,
        records: [...prev.records, nextRecord],
      };
    });
  };

  const handleDeleteCalfRecord = (id: string) => {
    setCalfState((prev) => ({
      ...prev,
      records: prev.records.filter((r) => r.id !== id),
    }));
  };

  const handleResetCalf = () => {
    const fresh = clearCalfState();
    setCalfState(fresh);
  };

  // =========================================================================
  // HANDLERS DE CIERRE COMPARTIDOS (PANTALLA 4) ENRUTADOS POR MÓDULO
  // =========================================================================
  const handleAddTreatment = (treatment: Omit<TreatmentRecord, 'id'>) => {
    const nextItem: TreatmentRecord = { ...treatment, id: generateId() };
    if (reportModule === 'inventario') {
      setInventoryState((prev) => {
        const cur = prev.closure ?? emptyClosure();
        return { ...prev, closure: { ...cur, treatments: [...cur.treatments, nextItem] } };
      });
    } else if (reportModule === 'pesaje') {
      setWeightState((prev) => ({
        ...prev,
        closure: { ...prev.closure, treatments: [...prev.closure.treatments, nextItem] },
      }));
    } else if (reportModule === 'leche') {
      setMilkState((prev) => ({
        ...prev,
        closure: { ...prev.closure, treatments: [...prev.closure.treatments, nextItem] },
      }));
    } else if (reportModule === 'crias') {
      setCalfState((prev) => ({
        ...prev,
        closure: { ...prev.closure, treatments: [...prev.closure.treatments, nextItem] },
      }));
    } else {
      setState((prev) => ({ ...prev, treatments: [...prev.treatments, nextItem] }));
    }
  };

  const handleUpdateTreatment = (id: string, updated: Omit<TreatmentRecord, 'id'>) => {
    if (reportModule === 'inventario') {
      setInventoryState((prev) => {
        const cur = prev.closure ?? emptyClosure();
        return {
          ...prev,
          closure: {
            ...cur,
            treatments: cur.treatments.map((t) => (t.id === id ? { ...t, ...updated } : t)),
          },
        };
      });
    } else if (reportModule === 'pesaje') {
      setWeightState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          treatments: prev.closure.treatments.map((t) =>
            t.id === id ? { ...t, ...updated } : t
          ),
        },
      }));
    } else if (reportModule === 'leche') {
      setMilkState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          treatments: prev.closure.treatments.map((t) =>
            t.id === id ? { ...t, ...updated } : t
          ),
        },
      }));
    } else if (reportModule === 'crias') {
      setCalfState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          treatments: prev.closure.treatments.map((t) =>
            t.id === id ? { ...t, ...updated } : t
          ),
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        treatments: prev.treatments.map((t) => (t.id === id ? { ...t, ...updated } : t)),
      }));
    }
  };

  const handleDeleteTreatment = (id: string) => {
    if (reportModule === 'inventario') {
      setInventoryState((prev) => {
        const cur = prev.closure ?? emptyClosure();
        return {
          ...prev,
          closure: { ...cur, treatments: cur.treatments.filter((t) => t.id !== id) },
        };
      });
    } else if (reportModule === 'pesaje') {
      setWeightState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          treatments: prev.closure.treatments.filter((t) => t.id !== id),
        },
      }));
    } else if (reportModule === 'leche') {
      setMilkState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          treatments: prev.closure.treatments.filter((t) => t.id !== id),
        },
      }));
    } else if (reportModule === 'crias') {
      setCalfState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          treatments: prev.closure.treatments.filter((t) => t.id !== id),
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        treatments: prev.treatments.filter((t) => t.id !== id),
      }));
    }
  };

  const handleAddRecommendation = (text: string) => {
    if (reportModule === 'inventario') {
      setInventoryState((prev) => {
        const cur = prev.closure ?? emptyClosure();
        return {
          ...prev,
          closure: { ...cur, recommendations: [...cur.recommendations, text] },
        };
      });
    } else if (reportModule === 'pesaje') {
      setWeightState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          recommendations: [...prev.closure.recommendations, text],
        },
      }));
    } else if (reportModule === 'leche') {
      setMilkState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          recommendations: [...prev.closure.recommendations, text],
        },
      }));
    } else if (reportModule === 'crias') {
      setCalfState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          recommendations: [...prev.closure.recommendations, text],
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        recommendations: [...prev.recommendations, text],
      }));
    }
  };

  const handleDeleteRecommendation = (index: number) => {
    if (reportModule === 'inventario') {
      setInventoryState((prev) => {
        const cur = prev.closure ?? emptyClosure();
        return {
          ...prev,
          closure: {
            ...cur,
            recommendations: cur.recommendations.filter((_, idx) => idx !== index),
          },
        };
      });
    } else if (reportModule === 'pesaje') {
      setWeightState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          recommendations: prev.closure.recommendations.filter((_, idx) => idx !== index),
        },
      }));
    } else if (reportModule === 'leche') {
      setMilkState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          recommendations: prev.closure.recommendations.filter((_, idx) => idx !== index),
        },
      }));
    } else if (reportModule === 'crias') {
      setCalfState((prev) => ({
        ...prev,
        closure: {
          ...prev.closure,
          recommendations: prev.closure.recommendations.filter((_, idx) => idx !== index),
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        recommendations: prev.recommendations.filter((_, idx) => idx !== index),
      }));
    }
  };

  const handleChangeGeneralNotes = (notes: string) => {
    if (reportModule === 'inventario') {
      setInventoryState((prev) => {
        const cur = prev.closure ?? emptyClosure();
        return { ...prev, closure: { ...cur, generalNotes: notes } };
      });
    } else if (reportModule === 'pesaje') {
      setWeightState((prev) => ({
        ...prev,
        closure: { ...prev.closure, generalNotes: notes },
      }));
    } else if (reportModule === 'leche') {
      setMilkState((prev) => ({
        ...prev,
        closure: { ...prev.closure, generalNotes: notes },
      }));
    } else if (reportModule === 'crias') {
      setCalfState((prev) => ({
        ...prev,
        closure: { ...prev.closure, generalNotes: notes },
      }));
    } else {
      setState((prev) => ({ ...prev, generalNotes: notes }));
    }
  };

  return (
    <>
      {screen === 'setup' && (
        <SessionSetupScreen
          session={state.session}
          palpationCount={state.animals.length}
          inventoryCount={inventoryState.animals.length}
          weightCount={weightState.records.length}
          milkCount={milkState.entries.length}
          calfCount={calfState.records.length}
          onStartSession={handleStartSession}
          onRequestResetPalpation={() => setResetModalOpen(true)}
          onRequestResetInventory={() => setResetInventoryModalOpen(true)}
          onRequestResetWeight={() => setResetWeightModalOpen(true)}
          onRequestResetMilk={() => setResetMilkModalOpen(true)}
          onRequestResetCalf={() => setResetCalfModalOpen(true)}
        />
      )}

      {screen === 'selector' && (
        <ActivitySelectorScreen
          session={state.session}
          palpationCount={state.animals.length}
          inventoryCount={inventoryState.animals.length}
          weightCount={weightState.records.length}
          milkCount={milkState.entries.length}
          calfCount={calfState.records.length}
          onEditSessionSetup={() => setScreen('setup')}
          onSelectPalpation={handleSelectPalpation}
          onSelectInventory={handleSelectInventory}
          onSelectWeight={handleSelectWeight}
          onSelectMilk={handleSelectMilk}
          onSelectCalf={handleSelectCalf}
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
          onGoToReport={() => {
            setReportModule('palpacion');
            setScreen('report');
          }}
          onEditSessionSetup={() => setScreen('setup')}
          onOpenActivitySelector={handleOpenActivitySelector}
          onRequestResetSession={() => setResetModalOpen(true)}
        />
      )}

      {screen === 'inventory' && (
        <InventoryScreen
          session={state.session}
          inventoryState={inventoryState}
          onOpenActivitySelector={handleOpenActivitySelector}
          onGoToReport={() => {
            setReportModule('inventario');
            setScreen('report');
          }}
          onToggleSound={handleToggleInventorySound}
          onSetBurstMode={handleSetInventoryBurstMode}
          onSaveAnimal={handleSaveInventoryAnimal}
          onDeleteAnimal={handleDeleteInventoryAnimal}
          onResetInventory={handleResetInventory}
        />
      )}

      {screen === 'weight' && (
        <WeightScreen
          session={state.session}
          weightState={weightState}
          onOpenActivitySelector={handleOpenActivitySelector}
          onGoToReport={() => {
            setReportModule('pesaje');
            setScreen('report');
          }}
          onToggleSound={handleToggleWeightSound}
          onSetFixedMode={handleSetWeightFixedMode}
          onSaveRecord={handleSaveWeightRecord}
          onDeleteRecord={handleDeleteWeightRecord}
          onResetWeight={handleResetWeight}
        />
      )}

      {screen === 'milk' && (
        <MilkScreen
          session={state.session}
          milkState={milkState}
          onOpenActivitySelector={handleOpenActivitySelector}
          onGoToReport={() => {
            setReportModule('leche');
            setScreen('report');
          }}
          onChangeShift={handleChangeMilkShift}
          onToggleSound={handleToggleMilkSound}
          onSaveEntry={handleSaveMilkEntry}
          onDeleteEntry={handleDeleteMilkEntry}
          onResetMilk={handleResetMilk}
        />
      )}

      {screen === 'calf' && (
        <CalfScreen
          session={state.session}
          calfState={calfState}
          onOpenActivitySelector={handleOpenActivitySelector}
          onGoToReport={() => {
            setReportModule('crias');
            setScreen('report');
          }}
          onToggleAutoSave={handleToggleCalfAutoSave}
          onToggleSound={handleToggleCalfSound}
          onSaveRecord={handleSaveCalfRecord}
          onDeleteRecord={handleDeleteCalfRecord}
          onResetCalf={handleResetCalf}
        />
      )}

      {screen === 'report' && (
        <ClosureReportScreen
          activeModule={reportModule}
          state={state}
          inventoryState={inventoryState}
          weightState={weightState}
          milkState={milkState}
          calfState={calfState}
          onBackToCorral={() => {
            if (reportModule === 'inventario') setScreen('inventory');
            else if (reportModule === 'pesaje') setScreen('weight');
            else if (reportModule === 'leche') setScreen('milk');
            else if (reportModule === 'crias') setScreen('calf');
            else setScreen('corral');
          }}
          onAddTreatment={handleAddTreatment}
          onUpdateTreatment={handleUpdateTreatment}
          onDeleteTreatment={handleDeleteTreatment}
          onAddRecommendation={handleAddRecommendation}
          onDeleteRecommendation={handleDeleteRecommendation}
          onChangeGeneralNotes={handleChangeGeneralNotes}
          onRequestResetModule={() => {
            if (reportModule === 'inventario') setResetInventoryModalOpen(true);
            else if (reportModule === 'pesaje') setResetWeightModalOpen(true);
            else if (reportModule === 'leche') setResetMilkModalOpen(true);
            else if (reportModule === 'crias') setResetCalfModalOpen(true);
            else setResetModalOpen(true);
          }}
        />
      )}

      <ResetSessionModal
        isOpen={resetModalOpen}
        animalCount={state.animals.length}
        farmName={state.session.farmName}
        onClose={() => setResetModalOpen(false)}
        onConfirmReset={handleConfirmResetSession}
      />

      <ResetInventoryModal
        isOpen={resetInventoryModalOpen}
        animalCount={inventoryState.animals.length}
        onClose={() => setResetInventoryModalOpen(false)}
        onConfirmReset={() => {
          handleResetInventory();
          setResetInventoryModalOpen(false);
          if (screen === 'report' && reportModule === 'inventario') {
            setScreen('inventory');
          }
        }}
      />

      <ResetWeightModal
        isOpen={resetWeightModalOpen}
        recordCount={weightState.records.length}
        onClose={() => setResetWeightModalOpen(false)}
        onConfirmReset={() => {
          handleResetWeight();
          setResetWeightModalOpen(false);
          if (screen === 'report' && reportModule === 'pesaje') {
            setScreen('weight');
          }
        }}
      />

      <ResetMilkModal
        isOpen={resetMilkModalOpen}
        entryCount={milkState.entries.length}
        onClose={() => setResetMilkModalOpen(false)}
        onConfirmReset={() => {
          handleResetMilk();
          setResetMilkModalOpen(false);
          if (screen === 'report' && reportModule === 'leche') {
            setScreen('milk');
          }
        }}
      />

      <ResetCalfModal
        isOpen={resetCalfModalOpen}
        recordCount={calfState.records.length}
        onClose={() => setResetCalfModalOpen(false)}
        onConfirmReset={() => {
          handleResetCalf();
          setResetCalfModalOpen(false);
          if (screen === 'report' && reportModule === 'crias') {
            setScreen('calf');
          }
        }}
      />

      <OfflineIndicator />
    </>
  );
}
