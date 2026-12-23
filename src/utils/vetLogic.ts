import type {
  AnimalRecord,
  CaptureDraft,
  EmptyStructure,
  IdType,
  SessionStatistics,
  Species,
} from '../types/vet';

export const GESTATION_DAYS: Record<Species, number> = {
  bovino: 283,
  bufalino: 310,
};

export const BOVINE_MONTHS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9] as const;
export const BUBALINE_MONTHS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export const EMPTY_STRUCTURES: EmptyStructure[] = ['CL', 'F10', 'F5', 'Quiste'];
export const CORRAL_STRUCTURES: EmptyStructure[] = ['F5', 'F10', 'CL', 'Quiste'];

export const CC_INTEGERS = [2, 3, 4] as const;
export const CC_DECIMALS = [0, 0.2, 0.4, 0.6, 0.8] as const;
export const LOW_CC_THRESHOLD = 3.0;

export function getGestationMonthsOptions(species: Species): readonly number[] {
  return species === 'bufalino' ? BUBALINE_MONTHS : BOVINE_MONTHS;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateDisplay(isoDate?: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Enmascara la entrada numérica progresiva al formato DD/MM/AAAA.
 */
export function formatDateMaskDMY(rawInput: string): string {
  const digits = rawInput.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Valida una fecha estricta en formato DD/MM/AAAA y la convierte a ISO (YYYY-MM-DD).
 * Rechaza meses/días imposibles (ej. 31/02/2026 o 29/02/2025).
 */
export function parseDMYToISO(dmy: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy.trim());
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Procesa una lectura cruda del bastón RFID Bluetooth (HID):
 * elimina cualquier carácter no numérico y extrae los últimos 6 dígitos.
 */
export function extractRfidLast6(rawInput: string): string {
  const digits = rawInput.replace(/\D/g, '');
  if (!digits) return '';
  return digits.slice(-6);
}

/**
 * Formatea la identificación para mostrarla en la interfaz móvil.
 */
export function formatAnimalIdUI(idType: IdType, idValue: string): string {
  if (idType === 'chip') return `Chip ${idValue}`;
  if (idType === 'manual') return `S/chip ${idValue}`;
  return `S/N #${idValue}`;
}

/**
 * Formatea la identificación exactamente como exige el reporte PDF:
 * - Chip: 264754
 * - Manual: S/chip 564478
 * - S/N: S/N #1
 */
export function formatAnimalIdPDF(idType: IdType, idValue: string): string {
  if (idType === 'chip') return idValue;
  if (idType === 'manual') return `S/chip ${idValue}`;
  return `S/N #${idValue}`;
}

/**
 * Calcula la Fecha Probable de Parto (FPP) sumando los días restantes de gestación
 * (283 días Bovino / 310 días Bufalino) a partir de la fecha de palpación.
 * Se considera 1 mes = 30 días de gestación transcurridos.
 */
export function calculateFPP(
  examDateISO: string,
  species: Species,
  gestationMonths: number
): string {
  const [yStr, mStr, dStr] = examDateISO.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d) return '';

  const totalDays = GESTATION_DAYS[species];
  const elapsedDays = Math.round(gestationMonths * 30);
  const remainingDays = Math.max(0, totalDays - elapsedDays);

  const utcDate = new Date(Date.UTC(y, m - 1, d));
  utcDate.setUTCDate(utcDate.getUTCDate() + remainingDays);

  const fy = utcDate.getUTCFullYear();
  const fm = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const fd = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${fy}-${fm}-${fd}`;
}

/**
 * Recalcula la Fecha Probable de Parto (FPP) de todos los animales preñados
 * cuando se modifica la especie o la fecha de la jornada en Apertura.
 * Preserva intactos ID, diagnóstico, CC, notas y animales vacíos.
 */
export function recalculateAnimalsForSession(
  animals: AnimalRecord[],
  examDateISO: string,
  species: Species
): AnimalRecord[] {
  return animals.map((animal) => {
    if (animal.status !== 'prenada' || typeof animal.gestationMonths !== 'number') {
      return animal;
    }
    return {
      ...animal,
      fpp: calculateFPP(examDateISO, species, animal.gestationMonths),
    };
  });
}

export function getNextSnNumber(animals: AnimalRecord[]): string {
  let maxSn = 0;
  for (const animal of animals) {
    if (animal.idType === 'sn') {
      const n = parseInt(animal.idValue, 10);
      if (!Number.isNaN(n) && n > maxSn) {
        maxSn = n;
      }
    }
  }
  return String(maxSn + 1);
}

export function createEmptyDraft(): CaptureDraft {
  return {
    idType: null,
    idValue: '',
    status: null,
    gestationMonths: null,
    structure: null,
    ovary: null,
    ccInt: null,
    ccDec: null,
    note: '',
  };
}

export function computeCCValue(ccInt: number | null, ccDec: number | null): number | null {
  if (ccInt === null || ccDec === null) return null;
  return Number((ccInt + ccDec).toFixed(1));
}

export function isCaptureComplete(draft: CaptureDraft): boolean {
  const hasValidId = draft.idType !== null && draft.idValue.trim().length > 0;
  if (!hasValidId) return false;

  const hasValidDiagnosis =
    (draft.status === 'prenada' && draft.gestationMonths !== null) ||
    (draft.status === 'vacia' && draft.structure !== null && draft.ovary !== null);
  if (!hasValidDiagnosis) return false;

  const hasValidCC = draft.ccInt !== null && draft.ccDec !== null;
  return hasValidCC;
}

/**
 * Determina si el usuario ya ingresó algún dato parcial en pantalla (diagnóstico, CC o nota)
 * para evitar sobrescribir accidentalmente ante una lectura de bastón RFID.
 */
export function hasUnsavedClinicalProgress(draft: CaptureDraft): boolean {
  return (
    draft.status !== null ||
    draft.gestationMonths !== null ||
    draft.structure !== null ||
    draft.ovary !== null ||
    draft.ccInt !== null ||
    draft.ccDec !== null ||
    draft.note.trim().length > 0
  );
}

export function findDuplicateAnimal(
  animals: AnimalRecord[],
  idType: IdType,
  idValue: string,
  excludeRecordId?: string | null
): AnimalRecord | undefined {
  const cleanVal = idValue.trim();
  if (!cleanVal) return undefined;
  return animals.find(
    (a) =>
      a.id !== excludeRecordId &&
      a.idType === idType &&
      a.idValue.trim() === cleanVal
  );
}

/**
 * Orden ascendente por número de identificación (Chip o S/chip),
 * dejando todos los registros S/N # al final ordenados por correlativo.
 */
export function sortAnimalsAscendingForReport(animals: AnimalRecord[]): AnimalRecord[] {
  return [...animals].sort((a, b) => {
    const aIsSn = a.idType === 'sn';
    const bIsSn = b.idType === 'sn';
    if (aIsSn !== bIsSn) {
      return aIsSn ? 1 : -1;
    }
    const numA = parseInt(a.idValue.replace(/\D/g, ''), 10);
    const numB = parseInt(b.idValue.replace(/\D/g, ''), 10);
    const safeA = Number.isNaN(numA) ? Number.MAX_SAFE_INTEGER : numA;
    const safeB = Number.isNaN(numB) ? Number.MAX_SAFE_INTEGER : numB;
    if (safeA !== safeB) {
      return safeA - safeB;
    }
    if (a.idValue !== b.idValue) {
      return a.idValue.localeCompare(b.idValue, 'es', { numeric: true });
    }
    if (a.idType !== b.idType) {
      return a.idType === 'chip' ? -1 : 1;
    }
    return a.createdAt - b.createdAt;
  });
}

export function calculateSessionStatistics(
  animals: AnimalRecord[],
  species: Species
): SessionStatistics {
  const total = animals.length;
  const pregnant = animals.filter((a) => a.status === 'prenada');
  const empty = animals.filter((a) => a.status === 'vacia');

  const pregnantCount = pregnant.length;
  const emptyCount = empty.length;
  const pregnantPct = total > 0 ? (pregnantCount / total) * 100 : 0;
  const emptyPct = total > 0 ? (emptyCount / total) * 100 : 0;

  const avgGestationMonths =
    pregnantCount > 0
      ? pregnant.reduce((acc, a) => acc + (a.gestationMonths ?? 0), 0) / pregnantCount
      : 0;

  const avgCCAll =
    total > 0 ? animals.reduce((acc, a) => acc + a.cc, 0) / total : 0;
  const avgCCPregnant =
    pregnantCount > 0
      ? pregnant.reduce((acc, a) => acc + a.cc, 0) / pregnantCount
      : 0;
  const avgCCEmpty =
    emptyCount > 0
      ? empty.reduce((acc, a) => acc + a.cc, 0) / emptyCount
      : 0;

  const monthsList = getGestationMonthsOptions(species);
  const pregnantByMonth = monthsList.map((m) => ({
    month: m,
    label: `${m}m`,
    count: pregnant.filter((a) => a.gestationMonths === m).length,
  }));

  const emptyByStructure = EMPTY_STRUCTURES.map((st) => {
    const count = empty.filter((a) => a.structure === st).length;
    return {
      structure: st,
      count,
      pctOfEmpty: emptyCount > 0 ? (count / emptyCount) * 100 : 0,
    };
  });

  const cyclingEmptyCount = empty.filter(
    (a) => a.structure === 'CL' || a.structure === 'F10'
  ).length;
  const cyclingEmptyPct = emptyCount > 0 ? (cyclingEmptyCount / emptyCount) * 100 : 0;
  const anestrusEmptyCount = emptyCount - cyclingEmptyCount;

  const lowCCAnimals = sortAnimalsAscendingForReport(
    animals.filter((a) => a.cc <= LOW_CC_THRESHOLD)
  );
  const lowCCCount = lowCCAnimals.length;
  const lowCCPct = total > 0 ? (lowCCCount / total) * 100 : 0;

  const executiveSummaryText =
    total > 0
      ? `Se evaluaron un total de ${total} ${total === 1 ? 'animal' : 'animales'}, obteniendo ${pregnantCount} ${pregnantCount === 1 ? 'preñada' : 'preñadas'} (${pregnantPct.toFixed(1)}%) con un promedio de gestación de ${avgGestationMonths.toFixed(1)} meses, y ${emptyCount} ${emptyCount === 1 ? 'vacía' : 'vacías'} (${emptyPct.toFixed(1)}%). La condición corporal promedio del lote fue de ${avgCCAll.toFixed(1)}.`
      : 'No se registraron animales evaluados en esta jornada.';

  return {
    total,
    pregnantCount,
    pregnantPct,
    emptyCount,
    emptyPct,
    avgGestationMonths,
    avgCCAll,
    avgCCPregnant,
    avgCCEmpty,
    cyclingEmptyCount,
    cyclingEmptyPct,
    anestrusEmptyCount,
    lowCCCount,
    lowCCPct,
    lowCCAnimals,
    pregnantByMonth,
    emptyByStructure,
    executiveSummaryText,
  };
}
