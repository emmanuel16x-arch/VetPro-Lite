import type {
  InventoryRecord,
  InventorySessionState,
  InventorySettings,
  InventorySex,
  InventoryStageIndex,
} from '../types/inventory';
import type { ModuleClosureData, Species, TreatmentRecord } from '../types/vet';
import {
  getStageLabel,
  inferSexAndStageFromLegacyCategory,
} from './inventoryLogic';

export const INVENTORY_STORAGE_KEY = 'vetpro_lite_inventory_session_v2';

function isValidSex(val: unknown): val is InventorySex {
  return val === 'hembra' || val === 'macho';
}

function isValidStageIndex(val: unknown): val is InventoryStageIndex {
  return val === 0 || val === 1 || val === 2 || val === 3;
}

export function createInitialInventoryState(): InventorySessionState {
  return {
    animals: [],
    settings: {
      soundEnabled: true,
      burstMode: false,
      lockedSex: null,
      lockedStageIndex: null,
    },
    closure: {
      treatments: [],
      recommendations: [],
      generalNotes: '',
    },
  };
}

interface RawPersistedInventory {
  animals?: unknown[];
  settings?: Record<string, unknown>;
  closure?: {
    treatments?: unknown[];
    recommendations?: unknown[];
    generalNotes?: unknown;
  };
}

export function loadInventoryState(species: Species = 'bovino'): InventorySessionState {
  if (typeof window === 'undefined') return createInitialInventoryState();
  try {
    const raw = window.localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return createInitialInventoryState();
    const parsed = JSON.parse(raw) as RawPersistedInventory;
    const fallback = createInitialInventoryState();

    const animals: InventoryRecord[] = Array.isArray(parsed.animals)
      ? parsed.animals.map((entry) => {
          const rawItem =
            entry && typeof entry === 'object'
              ? (entry as Record<string, unknown>)
              : {};
          const id = typeof rawItem.id === 'string' ? rawItem.id : String(Date.now());
          const idType =
            rawItem.idType === 'chip' ||
            rawItem.idType === 'manual' ||
            rawItem.idType === 'sn'
              ? rawItem.idType
              : 'manual';
          const idValue = typeof rawItem.idValue === 'string' ? rawItem.idValue : '';
          const note = typeof rawItem.note === 'string' ? rawItem.note : '';
          const createdAt =
            typeof rawItem.createdAt === 'number' ? rawItem.createdAt : Date.now();

          if (isValidSex(rawItem.sex) && isValidStageIndex(rawItem.stageIndex)) {
            const categoryLabel =
              typeof rawItem.categoryLabel === 'string' && rawItem.categoryLabel.trim()
                ? rawItem.categoryLabel
                : getStageLabel(species, rawItem.sex, rawItem.stageIndex);

            return {
              id,
              idType,
              idValue,
              sex: rawItem.sex,
              stageIndex: rawItem.stageIndex,
              categoryLabel,
              note,
              createdAt,
            };
          }

          const legacyCategory =
            typeof rawItem.category === 'string' ? rawItem.category : 'vaca';
          const inferred = inferSexAndStageFromLegacyCategory(
            species,
            legacyCategory,
            rawItem.sex
          );
          return {
            id,
            idType,
            idValue,
            sex: inferred.sex,
            stageIndex: inferred.stageIndex,
            categoryLabel: getStageLabel(species, inferred.sex, inferred.stageIndex),
            note,
            createdAt,
          };
        })
      : [];

    const rawSettings: Record<string, unknown> =
      parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    let lockedSex: InventorySex | null = isValidSex(rawSettings.lockedSex)
      ? rawSettings.lockedSex
      : null;
    let lockedStageIndex: InventoryStageIndex | null = isValidStageIndex(
      rawSettings.lockedStageIndex
    )
      ? rawSettings.lockedStageIndex
      : null;

    if (
      (lockedSex === null || lockedStageIndex === null) &&
      typeof rawSettings.lockedCategory === 'string'
    ) {
      const inferredLock = inferSexAndStageFromLegacyCategory(
        species,
        rawSettings.lockedCategory,
        rawSettings.lockedSex
      );
      lockedSex = inferredLock.sex;
      lockedStageIndex = inferredLock.stageIndex;
    }

    const hasValidLock = lockedSex !== null && lockedStageIndex !== null;
    const settings: InventorySettings = {
      soundEnabled:
        typeof rawSettings.soundEnabled === 'boolean'
          ? rawSettings.soundEnabled
          : fallback.settings.soundEnabled,
      burstMode:
        hasValidLock && typeof rawSettings.burstMode === 'boolean'
          ? rawSettings.burstMode
          : false,
      lockedSex: hasValidLock ? lockedSex : null,
      lockedStageIndex: hasValidLock ? lockedStageIndex : null,
    };

    const rawClosure =
      parsed.closure && typeof parsed.closure === 'object' ? parsed.closure : {};
    const closure: ModuleClosureData = {
      treatments: Array.isArray(rawClosure.treatments)
        ? (rawClosure.treatments as TreatmentRecord[])
        : [],
      recommendations: Array.isArray(rawClosure.recommendations)
        ? rawClosure.recommendations.filter((r): r is string => typeof r === 'string')
        : [],
      generalNotes:
        typeof rawClosure.generalNotes === 'string' ? rawClosure.generalNotes : '',
    };

    return {
      animals,
      settings,
      closure,
    };
  } catch {
    return createInitialInventoryState();
  }
}

export function saveInventoryState(state: InventorySessionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota si el almacenamiento local está lleno
  }
}

export function clearInventoryState(): InventorySessionState {
  const fresh = createInitialInventoryState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(INVENTORY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return fresh;
}
