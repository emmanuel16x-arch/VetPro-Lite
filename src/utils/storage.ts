import type { VetSessionState } from '../types/vet';
import { getTodayISO } from './vetLogic';

export const STORAGE_KEY = 'vetpro_lite_active_session_v1';

export function createInitialSessionState(): VetSessionState {
  return {
    session: {
      species: 'bovino',
      farmName: '',
      ownerName: '',
      lotName: '',
      date: getTodayISO(),
      started: false,
    },
    animals: [],
    treatments: [],
    recommendations: [],
    generalNotes: '',
    settings: {
      soundEnabled: true,
      autoAdvance: true,
    },
  };
}

export function loadSessionState(): VetSessionState {
  if (typeof window === 'undefined') return createInitialSessionState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSessionState();
    const parsed = JSON.parse(raw) as Partial<VetSessionState>;
    const fallback = createInitialSessionState();

    return {
      session: {
        ...fallback.session,
        ...(parsed.session ?? {}),
      },
      animals: Array.isArray(parsed.animals) ? parsed.animals : [],
      treatments: Array.isArray(parsed.treatments) ? parsed.treatments : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      generalNotes: typeof parsed.generalNotes === 'string' ? parsed.generalNotes : '',
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return createInitialSessionState();
  }
}

export function saveSessionState(state: VetSessionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota si almacenamiento está lleno
  }
}

export function clearSessionState(): VetSessionState {
  const fresh = createInitialSessionState();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return fresh;
}
