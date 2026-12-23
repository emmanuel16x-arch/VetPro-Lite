import type { MilkEntry, MilkSessionState, MilkShift } from '../types/milk';
import type { ModuleClosureData, TreatmentRecord } from '../types/vet';

export const MILK_STORAGE_KEY = 'vetpro_lite_milk_session_v3';

function isValidMilkShift(val: unknown): val is MilkShift {
  return val === 'AM' || val === 'PM';
}

export function createInitialMilkState(): MilkSessionState {
  return {
    entries: [],
    activeShift: 'AM',
    soundEnabled: true,
    closure: {
      treatments: [],
      recommendations: [],
      generalNotes: '',
    },
  };
}

interface RawPersistedMilk {
  entries?: unknown[];
  activeShift?: unknown;
  soundEnabled?: unknown;
  closure?: {
    treatments?: unknown;
    recommendations?: unknown;
    generalNotes?: unknown;
  };
}

function normalizeClosure(raw: RawPersistedMilk['closure']): ModuleClosureData {
  if (!raw || typeof raw !== 'object') {
    return { treatments: [], recommendations: [], generalNotes: '' };
  }

  let treatments: TreatmentRecord[] = [];
  if (Array.isArray(raw.treatments)) {
    treatments = raw.treatments as TreatmentRecord[];
  } else if (typeof raw.treatments === 'string' && raw.treatments.trim()) {
    treatments = [
      {
        id: 'legacy-milk-t',
        product: raw.treatments.trim(),
        doseCc: 1,
        targetGroup: 'Todo el lote',
      },
    ];
  }

  let recommendations: string[] = [];
  if (Array.isArray(raw.recommendations)) {
    recommendations = raw.recommendations.filter(
      (r): r is string => typeof r === 'string' && r.trim().length > 0
    );
  } else if (typeof raw.recommendations === 'string' && raw.recommendations.trim()) {
    recommendations = raw.recommendations
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }

  return {
    treatments,
    recommendations,
    generalNotes: typeof raw.generalNotes === 'string' ? raw.generalNotes : '',
  };
}

export function loadMilkState(): MilkSessionState {
  if (typeof window === 'undefined') return createInitialMilkState();
  try {
    const raw = window.localStorage.getItem(MILK_STORAGE_KEY);
    if (!raw) return createInitialMilkState();
    const parsed = JSON.parse(raw) as RawPersistedMilk;
    const fallback = createInitialMilkState();

    const entries: MilkEntry[] = Array.isArray(parsed.entries)
      ? parsed.entries
          .map((item): MilkEntry | null => {
            if (!item || typeof item !== 'object') return null;
            const r = item as Record<string, unknown>;
            const kg = Number(r.kg);
            if (!Number.isFinite(kg) || kg <= 0) return null;
            return {
              id: typeof r.id === 'string' ? r.id : String(Date.now()),
              chipId: typeof r.chipId === 'string' ? r.chipId : '',
              isManual: Boolean(r.isManual),
              isNoId: Boolean(r.isNoId),
              shift: isValidMilkShift(r.shift) ? r.shift : 'AM',
              kg,
              notes: typeof r.notes === 'string' ? r.notes : '',
              timestamp:
                typeof r.timestamp === 'string'
                  ? r.timestamp
                  : new Date().toISOString(),
            };
          })
          .filter((item): item is MilkEntry => item !== null)
      : [];

    return {
      entries,
      activeShift: isValidMilkShift(parsed.activeShift)
        ? parsed.activeShift
        : fallback.activeShift,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : fallback.soundEnabled,
      closure: normalizeClosure(parsed.closure),
    };
  } catch {
    return createInitialMilkState();
  }
}

export function saveMilkState(state: MilkSessionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MILK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota si almacenamiento está lleno
  }
}

export function clearMilkState(): MilkSessionState {
  const fresh = createInitialMilkState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(MILK_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return fresh;
}
