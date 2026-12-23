import type {
  ConsolidatedMilkRow,
  MilkEntry,
  MilkExportSortOrder,
  MilkShift,
  MilkStatistics,
} from '../types/milk';
import type { IdType } from '../types/vet';

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function normalizeMilkChipKey(chipId: string): string {
  return chipId.trim().replace(/\s+/g, '').toUpperCase();
}

export function getMilkEntryIdType(entry: {
  isManual: boolean;
  isNoId: boolean;
}): IdType {
  if (entry.isNoId) return 'sn';
  if (entry.isManual) return 'manual';
  return 'chip';
}

export function formatMilkIdUI(entry: {
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
}): string {
  if (entry.isNoId) return `S/N #${entry.chipId}`;
  if (entry.isManual) return `S/chip ${entry.chipId}`;
  return `Chip ${entry.chipId}`;
}

export function formatMilkIdPDF(entry: {
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
}): string {
  if (entry.isNoId) return `S/N #${entry.chipId}`;
  if (entry.isManual) return `S/chip ${entry.chipId}`;
  return entry.chipId;
}

export function getNextMilkSnNumber(entries: MilkEntry[]): number {
  let maxSn = 0;
  for (const e of entries) {
    if (e.isNoId) {
      const n = parseInt(e.chipId, 10);
      if (!Number.isNaN(n) && n > maxSn) {
        maxSn = n;
      }
    }
  }
  return maxSn + 1;
}

export function parseMilkKgInput(raw: string): number | null {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return null;
  const val = Number(normalized);
  if (!Number.isFinite(val) || val <= 0 || val > 200) return null;
  return round1(val);
}

function mergeDistinctNotes(existing?: string, incoming?: string): string {
  const a = (existing ?? '').trim();
  const b = (incoming ?? '').trim();
  if (!a) return b;
  if (!b) return a;
  if (a.toLowerCase() === b.toLowerCase()) return a;
  const parts = a.split(' · ').map((p) => p.trim().toLowerCase());
  if (parts.includes(b.toLowerCase())) return a;
  return `${a} · ${b}`;
}

export function upsertMilkEntry(
  entries: MilkEntry[],
  nextEntry: MilkEntry,
  existingId?: string
): MilkEntry[] {
  if (existingId) {
    return entries.map((e) => (e.id === existingId ? { ...nextEntry, id: existingId } : e));
  }

  if (!nextEntry.isNoId) {
    const targetKey = normalizeMilkChipKey(nextEntry.chipId);
    const sameShiftIdx = entries.findIndex(
      (e) =>
        !e.isNoId &&
        e.shift === nextEntry.shift &&
        normalizeMilkChipKey(e.chipId) === targetKey
    );

    if (sameShiftIdx !== -1) {
      return entries.map((e, idx) =>
        idx === sameShiftIdx
          ? {
              ...e,
              chipId: nextEntry.chipId.trim(),
              isManual: nextEntry.isManual,
              kg: nextEntry.kg,
              notes: mergeDistinctNotes(e.notes, nextEntry.notes),
              timestamp: nextEntry.timestamp,
            }
          : e
      );
    }
  }

  return [...entries, nextEntry];
}

export function findShiftMilkEntry(
  entries: MilkEntry[],
  chipId: string,
  shift: MilkShift,
  ignoreId?: string | null
): MilkEntry | undefined {
  const targetKey = normalizeMilkChipKey(chipId);
  if (!targetKey) return undefined;
  return entries.find(
    (e) =>
      e.id !== ignoreId &&
      !e.isNoId &&
      e.shift === shift &&
      normalizeMilkChipKey(e.chipId) === targetKey
  );
}

export function consolidateMilkRecords(entries: MilkEntry[]): ConsolidatedMilkRow[] {
  const rows: ConsolidatedMilkRow[] = [];
  const chipIndexMap = new Map<string, number>();

  for (const entry of entries) {
    const kg = round1(entry.kg);
    if (!Number.isFinite(kg) || kg <= 0) continue;

    if (entry.isNoId) {
      const amKg = entry.shift === 'AM' ? kg : null;
      const pmKg = entry.shift === 'PM' ? kg : null;
      rows.push({
        id: `sn-${entry.id}`,
        chipId: entry.chipId.trim(),
        isManual: false,
        isNoId: true,
        amKg,
        pmKg,
        totalKg: round1((amKg ?? 0) + (pmKg ?? 0)),
        notes: entry.notes?.trim() ?? '',
        firstTimestamp: entry.timestamp,
      });
      continue;
    }

    const normalizedKey = normalizeMilkChipKey(entry.chipId);
    const existingIdx = chipIndexMap.get(normalizedKey);

    if (existingIdx === undefined) {
      const amKg = entry.shift === 'AM' ? kg : null;
      const pmKg = entry.shift === 'PM' ? kg : null;
      chipIndexMap.set(normalizedKey, rows.length);
      rows.push({
        id: `chip-${normalizedKey}`,
        chipId: entry.chipId.trim(),
        isManual: entry.isManual,
        isNoId: false,
        amKg,
        pmKg,
        totalKg: round1((amKg ?? 0) + (pmKg ?? 0)),
        notes: entry.notes?.trim() ?? '',
        firstTimestamp: entry.timestamp,
      });
    } else {
      const current = rows[existingIdx];
      const nextAmKg = entry.shift === 'AM' ? kg : current.amKg;
      const nextPmKg = entry.shift === 'PM' ? kg : current.pmKg;
      rows[existingIdx] = {
        ...current,
        isManual: current.isManual && entry.isManual,
        amKg: nextAmKg,
        pmKg: nextPmKg,
        totalKg: round1((nextAmKg ?? 0) + (nextPmKg ?? 0)),
        notes: mergeDistinctNotes(current.notes, entry.notes),
      };
    }
  }

  return rows;
}

export function calculateMilkStatistics(rows: ConsolidatedMilkRow[]): MilkStatistics {
  const totalAnimals = rows.length;
  if (totalAnimals === 0) {
    return {
      totalAnimals: 0,
      totalMilkKg: 0,
      totalAmKg: 0,
      totalPmKg: 0,
      avgTotalKg: 0,
      avgAmKg: 0,
      avgPmKg: 0,
      maxTotalKg: 0,
      minTotalKg: 0,
      animalsWithBothShifts: 0,
      animalsOnlyAm: 0,
      animalsOnlyPm: 0,
    };
  }

  let totalMilkKg = 0;
  let totalAmKg = 0;
  let totalPmKg = 0;
  let amCount = 0;
  let pmCount = 0;
  let animalsWithBothShifts = 0;
  let animalsOnlyAm = 0;
  let animalsOnlyPm = 0;
  let maxTotalKg = rows[0].totalKg;
  let minTotalKg = rows[0].totalKg;

  for (const row of rows) {
    totalMilkKg += row.totalKg;
    if (row.totalKg > maxTotalKg) maxTotalKg = row.totalKg;
    if (row.totalKg < minTotalKg) minTotalKg = row.totalKg;

    const hasAm = row.amKg !== null;
    const hasPm = row.pmKg !== null;
    if (hasAm) {
      totalAmKg += row.amKg!;
      amCount += 1;
    }
    if (hasPm) {
      totalPmKg += row.pmKg!;
      pmCount += 1;
    }

    if (hasAm && hasPm) animalsWithBothShifts += 1;
    else if (hasAm) animalsOnlyAm += 1;
    else if (hasPm) animalsOnlyPm += 1;
  }

  return {
    totalAnimals,
    totalMilkKg: round1(totalMilkKg),
    totalAmKg: round1(totalAmKg),
    totalPmKg: round1(totalPmKg),
    avgTotalKg: round1(totalMilkKg / totalAnimals),
    avgAmKg: amCount > 0 ? round1(totalAmKg / amCount) : 0,
    avgPmKg: pmCount > 0 ? round1(totalPmKg / pmCount) : 0,
    maxTotalKg: round1(maxTotalKg),
    minTotalKg: round1(minTotalKg),
    animalsWithBothShifts,
    animalsOnlyAm,
    animalsOnlyPm,
  };
}

export function calculateMilkAlerts(
  rows: ConsolidatedMilkRow[],
  stats: MilkStatistics
): {
  missingShiftRows: ConsolidatedMilkRow[];
  lowProductionRows: ConsolidatedMilkRow[];
  lowThresholdKg: number;
} {
  const missingShiftRows = rows.filter((r) => r.amKg === null || r.pmKg === null);
  const lowThresholdKg = stats.totalAnimals > 0 ? round1(stats.avgTotalKg * 0.6) : 0;
  const lowProductionRows =
    stats.totalAnimals >= 2 && lowThresholdKg > 0
      ? rows
          .filter((r) => r.totalKg < lowThresholdKg)
          .sort((a, b) => a.totalKg - b.totalKg)
      : [];

  return {
    missingShiftRows,
    lowProductionRows,
    lowThresholdKg,
  };
}

export function sortConsolidatedMilkRows(
  rows: ConsolidatedMilkRow[],
  order: MilkExportSortOrder
): ConsolidatedMilkRow[] {
  if (order === 'total_desc') {
    return [...rows].sort((a, b) => {
      if (b.totalKg !== a.totalKg) return b.totalKg - a.totalKg;
      return a.firstTimestamp.localeCompare(b.firstTimestamp);
    });
  }
  if (order === 'chip_asc') {
    return [...rows].sort((a, b) => {
      if (a.isNoId !== b.isNoId) return a.isNoId ? 1 : -1;
      const cmp = a.chipId.localeCompare(b.chipId, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      if (cmp !== 0) return cmp;
      return a.firstTimestamp.localeCompare(b.firstTimestamp);
    });
  }
  return [...rows];
}
