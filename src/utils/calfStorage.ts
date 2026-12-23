import type { CalfRecord, CalfSessionState, CalfSex } from '../types/calf';
import type { ModuleClosureData, TreatmentRecord } from '../types/vet';

export const CALF_STORAGE_KEY = 'vetpro_lite_calf_session_v3';

function isValidCalfSex(val: unknown): val is CalfSex {
  return val === 'Hembra' || val === 'Macho';
}

export function createInitialCalfState(): CalfSessionState {
  return {
    records: [],
    autoSave: true,
    soundEnabled: true,
    closure: {
      treatments: [],
      recommendations: [],
      generalNotes: '',
    },
  };
}

interface RawPersistedCalf {
  records?: unknown[];
  autoSave?: unknown;
  soundEnabled?: unknown;
  closure?: {
    treatments?: unknown;
    recommendations?: unknown;
    generalNotes?: unknown;
  };
}

function normalizeClosure(raw: RawPersistedCalf['closure']): ModuleClosureData {
  if (!raw || typeof raw !== 'object') {
    return { treatments: [], recommendations: [], generalNotes: '' };
  }

  let treatments: TreatmentRecord[] = [];
  if (Array.isArray(raw.treatments)) {
    treatments = raw.treatments as TreatmentRecord[];
  } else if (typeof raw.treatments === 'string' && raw.treatments.trim()) {
    treatments = [
      {
        id: 'legacy-calf-t',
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

export function loadCalfState(): CalfSessionState {
  if (typeof window === 'undefined') return createInitialCalfState();
  try {
    const raw = window.localStorage.getItem(CALF_STORAGE_KEY);
    if (!raw) return createInitialCalfState();
    const parsed = JSON.parse(raw) as RawPersistedCalf;
    const fallback = createInitialCalfState();

    const records: CalfRecord[] = Array.isArray(parsed.records)
      ? parsed.records
          .map((item): CalfRecord | null => {
            if (!item || typeof item !== 'object') return null;
            const r = item as Record<string, unknown>;
            if (typeof r.motherChipId !== 'string' || typeof r.calfChipId !== 'string') {
              return null;
            }
            return {
              id: typeof r.id === 'string' ? r.id : String(Date.now()),
              motherChipId: r.motherChipId,
              motherIsManual: Boolean(r.motherIsManual),
              motherIsNoId: Boolean(r.motherIsNoId),
              calfChipId: r.calfChipId,
              calfIsManual: Boolean(r.calfIsManual),
              calfIsNoId: Boolean(r.calfIsNoId),
              calfSex: isValidCalfSex(r.calfSex) ? r.calfSex : 'Hembra',
              notes: typeof r.notes === 'string' ? r.notes : '',
              timestamp:
                typeof r.timestamp === 'string'
                  ? r.timestamp
                  : new Date().toISOString(),
            };
          })
          .filter((item): item is CalfRecord => item !== null)
      : [];

    return {
      records,
      autoSave:
        typeof parsed.autoSave === 'boolean' ? parsed.autoSave : fallback.autoSave,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : fallback.soundEnabled,
      closure: normalizeClosure(parsed.closure),
    };
  } catch {
    return createInitialCalfState();
  }
}

export function saveCalfState(state: CalfSessionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CALF_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota si almacenamiento está lleno
  }
}

export function clearCalfState(): CalfSessionState {
  const fresh = createInitialCalfState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(CALF_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return fresh;
}
