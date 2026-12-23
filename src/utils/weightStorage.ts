import type { ModuleClosureData, TreatmentRecord } from '../types/vet';
import type { WeightRecord, WeightSessionState, WeightSex } from '../types/weight';

export const WEIGHT_STORAGE_KEY = 'vetpro_lite_weight_session_v2';

function isValidWeightSex(val: unknown): val is WeightSex {
  return val === 'Hembra' || val === 'Macho';
}

export function createInitialWeightState(): WeightSessionState {
  return {
    records: [],
    closure: {
      treatments: [],
      recommendations: [],
      generalNotes: '',
    },
    settings: {
      soundEnabled: true,
      fixedMode: false,
      lockedSex: null,
    },
  };
}

interface RawPersistedWeight {
  records?: unknown[];
  closure?: {
    treatments?: unknown[];
    recommendations?: unknown[];
    generalNotes?: unknown;
  };
  settings?: Record<string, unknown>;
}

export function loadWeightState(): WeightSessionState {
  if (typeof window === 'undefined') return createInitialWeightState();
  try {
    const raw = window.localStorage.getItem(WEIGHT_STORAGE_KEY);
    if (!raw) return createInitialWeightState();
    const parsed = JSON.parse(raw) as RawPersistedWeight;
    const fallback = createInitialWeightState();

    const records: WeightRecord[] = Array.isArray(parsed.records)
      ? parsed.records
          .map((entry): WeightRecord | null => {
            if (!entry || typeof entry !== 'object') return null;
            const r = entry as Record<string, unknown>;
            const weightKg = Number(r.weightKg);
            if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
            return {
              id: typeof r.id === 'string' ? r.id : String(Date.now()),
              chipId: typeof r.chipId === 'string' ? r.chipId : '',
              isManual: Boolean(r.isManual),
              isNoId: Boolean(r.isNoId),
              sex: isValidWeightSex(r.sex) ? r.sex : 'Macho',
              weightKg,
              notes: typeof r.notes === 'string' ? r.notes : '',
              timestamp: typeof r.timestamp === 'number' ? r.timestamp : Date.now(),
            };
          })
          .filter((item): item is WeightRecord => item !== null)
      : [];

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

    const rawSettings =
      parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    const lockedSex = isValidWeightSex(rawSettings.lockedSex)
      ? rawSettings.lockedSex
      : null;

    return {
      records,
      closure,
      settings: {
        soundEnabled:
          typeof rawSettings.soundEnabled === 'boolean'
            ? rawSettings.soundEnabled
            : fallback.settings.soundEnabled,
        fixedMode:
          lockedSex !== null && typeof rawSettings.fixedMode === 'boolean'
            ? rawSettings.fixedMode
            : false,
        lockedSex,
      },
    };
  } catch {
    return createInitialWeightState();
  }
}

export function saveWeightState(state: WeightSessionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEIGHT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota si almacenamiento está lleno
  }
}

export function clearWeightState(): WeightSessionState {
  const fresh = createInitialWeightState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(WEIGHT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return fresh;
}
