import type {
  CalfExportSortOrder,
  CalfRecord,
  CalfSex,
  CalfStatistics,
} from '../types/calf';
import type { IdType, Species } from '../types/vet';

export function normalizeCalfChipKey(chipId: string): string {
  return chipId.trim().replace(/\s+/g, '').toUpperCase();
}

export function getCalfSexSpeciesLabel(
  sex: CalfSex,
  species: Species,
  plural = false
): string {
  if (species === 'bufalino') {
    if (sex === 'Hembra') return plural ? 'Bucerras' : 'Bucerra';
    return plural ? 'Bucerros' : 'Bucerro';
  }
  if (sex === 'Hembra') return plural ? 'Becerras' : 'Becerra';
  return plural ? 'Becerros' : 'Becerro';
}

export function formatCalfSideIdUI(
  chipId: string,
  isManual: boolean,
  isNoId: boolean
): string {
  if (isNoId) return `S/N #${chipId}`;
  if (isManual) return `S/chip ${chipId}`;
  return `Chip ${chipId}`;
}

export function formatCalfSideIdPDF(
  chipId: string,
  isManual: boolean,
  isNoId: boolean
): string {
  if (isNoId) return `S/N #${chipId}`;
  if (isManual) return `S/chip ${chipId}`;
  return chipId;
}

export function getIdTypeFromFlags(isManual: boolean, isNoId: boolean): IdType {
  if (isNoId) return 'sn';
  if (isManual) return 'manual';
  return 'chip';
}

export function getNextMotherSnNumber(records: CalfRecord[]): number {
  let maxSn = 0;
  for (const r of records) {
    if (r.motherIsNoId) {
      const n = parseInt(r.motherChipId, 10);
      if (!Number.isNaN(n) && n > maxSn) maxSn = n;
    }
  }
  return maxSn + 1;
}

export function getNextCalfSnNumber(records: CalfRecord[]): number {
  let maxSn = 0;
  for (const r of records) {
    if (r.calfIsNoId) {
      const n = parseInt(r.calfChipId, 10);
      if (!Number.isNaN(n) && n > maxSn) maxSn = n;
    }
  }
  return maxSn + 1;
}

export function hasRegisteredMotherChip(
  records: CalfRecord[],
  motherIdType: IdType | null,
  motherIdValue: string,
  ignoreRecordId?: string | null
): boolean {
  if (!motherIdType || motherIdType === 'sn') return false;
  const key = normalizeCalfChipKey(motherIdValue);
  if (!key) return false;
  return records.some(
    (r) =>
      r.id !== ignoreRecordId &&
      !r.motherIsNoId &&
      normalizeCalfChipKey(r.motherChipId) === key
  );
}

export function findDuplicateCalfChip(
  records: CalfRecord[],
  calfIdType: IdType,
  calfIdValue: string,
  ignoreRecordId?: string | null
): CalfRecord | undefined {
  if (calfIdType === 'sn') return undefined;
  const key = normalizeCalfChipKey(calfIdValue);
  if (!key) return undefined;
  return records.find(
    (r) =>
      r.id !== ignoreRecordId &&
      !r.calfIsNoId &&
      normalizeCalfChipKey(r.calfChipId) === key
  );
}

export function calculateCalfStatistics(records: CalfRecord[]): CalfStatistics {
  const totalPairs = records.length;
  if (totalPairs === 0) {
    return {
      totalPairs: 0,
      femaleCount: 0,
      maleCount: 0,
      femalePercent: 0,
      malePercent: 0,
      uniqueMothers: 0,
      twinsCount: 0,
    };
  }

  let femaleCount = 0;
  let maleCount = 0;
  const motherCounts = new Map<string, number>();

  for (const r of records) {
    if (r.calfSex === 'Hembra') femaleCount += 1;
    else maleCount += 1;

    if (!r.motherIsNoId) {
      const mKey = normalizeCalfChipKey(r.motherChipId);
      if (mKey) {
        motherCounts.set(mKey, (motherCounts.get(mKey) ?? 0) + 1);
      }
    }
  }

  let twinsCount = 0;
  for (const count of motherCounts.values()) {
    if (count > 1) twinsCount += 1;
  }

  return {
    totalPairs,
    femaleCount,
    maleCount,
    femalePercent: Math.round((femaleCount / totalPairs) * 1000) / 10,
    malePercent: Math.round((maleCount / totalPairs) * 1000) / 10,
    uniqueMothers: motherCounts.size,
    twinsCount,
  };
}

function compareCalfIdSides(
  aChip: string,
  aIsManual: boolean,
  aIsNoId: boolean,
  bChip: string,
  bIsManual: boolean,
  bIsNoId: boolean
): number {
  if (aIsNoId !== bIsNoId) return aIsNoId ? 1 : -1;
  const cmp = aChip.localeCompare(bChip, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
  if (cmp !== 0) return cmp;
  if (aIsManual !== bIsManual) return aIsManual ? 1 : -1;
  return 0;
}

export function sortCalfRecords(
  records: CalfRecord[],
  order: CalfExportSortOrder = 'pass'
): CalfRecord[] {
  if (order === 'pass') {
    return [...records];
  }

  return [...records].sort((a, b) => {
    if (order === 'mother_chip_asc') {
      const primary = compareCalfIdSides(
        a.motherChipId,
        a.motherIsManual,
        a.motherIsNoId,
        b.motherChipId,
        b.motherIsManual,
        b.motherIsNoId
      );
      if (primary !== 0) return primary;
      const secondary = compareCalfIdSides(
        a.calfChipId,
        a.calfIsManual,
        a.calfIsNoId,
        b.calfChipId,
        b.calfIsManual,
        b.calfIsNoId
      );
      if (secondary !== 0) return secondary;
    } else {
      const primary = compareCalfIdSides(
        a.calfChipId,
        a.calfIsManual,
        a.calfIsNoId,
        b.calfChipId,
        b.calfIsManual,
        b.calfIsNoId
      );
      if (primary !== 0) return primary;
      const secondary = compareCalfIdSides(
        a.motherChipId,
        a.motherIsManual,
        a.motherIsNoId,
        b.motherChipId,
        b.motherIsManual,
        b.motherIsNoId
      );
      if (secondary !== 0) return secondary;
    }

    return a.timestamp.localeCompare(b.timestamp);
  });
}
