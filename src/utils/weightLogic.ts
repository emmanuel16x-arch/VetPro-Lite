import type { IdType } from '../types/vet';
import type {
  WeightExportSortOrder,
  WeightRangeBucket,
  WeightRecord,
  WeightSex,
  WeightSexSummary,
  WeightStatistics,
} from '../types/weight';

export function getWeightRecordIdType(record: {
  isManual: boolean;
  isNoId: boolean;
}): IdType {
  if (record.isNoId) return 'sn';
  if (record.isManual) return 'manual';
  return 'chip';
}

export function formatWeightRecordIdUI(record: {
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
}): string {
  if (record.isNoId) return `S/N #${record.chipId}`;
  if (record.isManual) return `S/chip ${record.chipId}`;
  return `Chip ${record.chipId}`;
}

export function formatWeightRecordIdPDF(record: {
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
}): string {
  if (record.isNoId) return `S/N #${record.chipId}`;
  if (record.isManual) return `S/chip ${record.chipId}`;
  return record.chipId;
}

export function getNextWeightSnNumber(records: WeightRecord[]): number {
  let maxSn = 0;
  for (const r of records) {
    if (r.isNoId) {
      const n = parseInt(r.chipId, 10);
      if (!Number.isNaN(n) && n > maxSn) {
        maxSn = n;
      }
    }
  }
  return maxSn + 1;
}

export function findDuplicateWeightRecord(
  records: WeightRecord[],
  idType: IdType,
  chipId: string,
  ignoreId?: string | null
): WeightRecord | undefined {
  const clean = chipId.trim();
  if (!clean) return undefined;
  return records.find(
    (r) =>
      r.id !== ignoreId &&
      getWeightRecordIdType(r) === idType &&
      r.chipId.trim() === clean
  );
}

export function parseWeightKgInput(raw: string): number | null {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return null;
  const val = Number(normalized);
  if (!Number.isFinite(val) || val <= 0 || val > 2500) return null;
  return Math.round(val * 10) / 10;
}

export function calculateWeightStatistics(records: WeightRecord[]): WeightStatistics {
  const totalCabezas = records.length;
  const pesoTotalKg = records.reduce((acc, r) => acc + r.weightKg, 0);
  const pesoPromedioKg = totalCabezas > 0 ? pesoTotalKg / totalCabezas : 0;

  let pesoMinKg = 0;
  let pesoMaxKg = 0;
  if (totalCabezas > 0) {
    pesoMinKg = records[0].weightKg;
    pesoMaxKg = records[0].weightKg;
    for (const r of records) {
      if (r.weightKg < pesoMinKg) pesoMinKg = r.weightKg;
      if (r.weightKg > pesoMaxKg) pesoMaxKg = r.weightKg;
    }
  }

  const sexes: readonly WeightSex[] = ['Hembra', 'Macho'];
  const resumenPorSexo: WeightSexSummary[] = sexes.map((sex) => {
    const group = records.filter((r) => r.sex === sex);
    const count = group.length;
    const totalKg = group.reduce((acc, r) => acc + r.weightKg, 0);
    return {
      sex,
      count,
      pct: totalCabezas > 0 ? (count / totalCabezas) * 100 : 0,
      totalKg,
      avgKg: count > 0 ? totalKg / count : 0,
    };
  });

  const lt250Count = records.filter((r) => r.weightKg < 250).length;
  const r250_350Count = records.filter((r) => r.weightKg >= 250 && r.weightKg < 350).length;
  const r350_450Count = records.filter((r) => r.weightKg >= 350 && r.weightKg <= 450).length;
  const gt450Count = records.filter((r) => r.weightKg > 450).length;

  const pctOf = (count: number) => (totalCabezas > 0 ? (count / totalCabezas) * 100 : 0);

  const distribucionPorRangos: WeightRangeBucket[] = [
    { key: 'lt_250', label: '< 250 kg', count: lt250Count, pct: pctOf(lt250Count) },
    {
      key: '250_350',
      label: '250 - 350 kg',
      count: r250_350Count,
      pct: pctOf(r250_350Count),
    },
    {
      key: '350_450',
      label: '350 - 450 kg',
      count: r350_450Count,
      pct: pctOf(r350_450Count),
    },
    { key: 'gt_450', label: '> 450 kg', count: gt450Count, pct: pctOf(gt450Count) },
  ];

  return {
    totalCabezas,
    pesoTotalKg,
    pesoPromedioKg,
    pesoMinKg,
    pesoMaxKg,
    resumenPorSexo,
    distribucionPorRangos,
  };
}

export function sortWeightRecords(
  records: WeightRecord[],
  order: WeightExportSortOrder
): WeightRecord[] {
  if (order === 'weight_desc') {
    return [...records].sort((a, b) => {
      if (b.weightKg !== a.weightKg) return b.weightKg - a.weightKg;
      return a.timestamp - b.timestamp;
    });
  }
  if (order === 'chip_asc') {
    return [...records].sort((a, b) => {
      if (a.isNoId !== b.isNoId) return a.isNoId ? 1 : -1;
      const cmp = a.chipId.localeCompare(b.chipId, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      if (cmp !== 0) return cmp;
      return a.timestamp - b.timestamp;
    });
  }
  return [...records].sort((a, b) => a.timestamp - b.timestamp);
}

export function calculateWeightExtremes(
  records: WeightRecord[],
  limit = 5
): {
  topHeavy: WeightRecord[];
  bottomLight: WeightRecord[];
} {
  if (records.length === 0) {
    return { topHeavy: [], bottomLight: [] };
  }
  const byDesc = [...records].sort((a, b) => {
    if (b.weightKg !== a.weightKg) return b.weightKg - a.weightKg;
    return a.timestamp - b.timestamp;
  });

  const topCount =
    records.length <= limit ? Math.ceil(records.length / 2) : limit;
  const topHeavy = byDesc.slice(0, topCount);
  const topIds = new Set(topHeavy.map((r) => r.id));

  const bottomLight = [...records]
    .filter((r) => !topIds.has(r.id))
    .sort((a, b) => {
      if (a.weightKg !== b.weightKg) return a.weightKg - b.weightKg;
      return a.timestamp - b.timestamp;
    })
    .slice(0, limit);

  return { topHeavy, bottomLight };
}
