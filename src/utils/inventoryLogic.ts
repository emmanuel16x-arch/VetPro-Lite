import type {
  InventoryCategoryStat,
  InventoryExportSortOrder,
  InventoryRecord,
  InventorySex,
  InventoryStageIndex,
  InventoryStatistics,
} from '../types/inventory';
import type { IdType, Species } from '../types/vet';

export const STAGE_LABELS: Record<
  Species,
  Record<InventorySex, readonly [string, string, string, string]>
> = {
  bovino: {
    hembra: ['Becerra', 'Mauta', 'Novilla', 'Vaca'],
    macho: ['Becerro', 'Maute', 'Novillo', 'Toro'],
  },
  bufalino: {
    hembra: ['Bucerra', 'Mauta', 'Bubilla', 'Búfala'],
    macho: ['Bucerro', 'Maute', 'Bubillo', 'Búfalo'],
  },
};

export const STAGE_INDICES: readonly InventoryStageIndex[] = [0, 1, 2, 3];

export function getStageLabel(
  species: Species,
  sex: InventorySex,
  stageIndex: InventoryStageIndex
): string {
  return STAGE_LABELS[species][sex][stageIndex];
}

/**
 * Actualiza las etiquetas visibles (`categoryLabel`) de todos los registros de
 * inventario al cambiar la especie en Apertura, preservando (sex, stageIndex).
 */
export function refreshInventoryLabelsForSpecies(
  animals: InventoryRecord[],
  species: Species
): InventoryRecord[] {
  return animals.map((animal) => ({
    ...animal,
    categoryLabel: getStageLabel(species, animal.sex, animal.stageIndex),
  }));
}

export function getStageOptions(
  species: Species,
  sex: InventorySex
): Array<{ stageIndex: InventoryStageIndex; label: string }> {
  return STAGE_INDICES.map((stageIndex) => ({
    stageIndex,
    label: STAGE_LABELS[species][sex][stageIndex],
  }));
}

export function inferSexAndStageFromLegacyCategory(
  _species: Species,
  rawCategory: string,
  explicitSex?: unknown
): { sex: InventorySex; stageIndex: InventoryStageIndex } {
  const normalized = rawCategory.trim().toLowerCase();
  const fallbackSex: InventorySex = explicitSex === 'macho' ? 'macho' : 'hembra';

  switch (normalized) {
    case 'becerra':
    case 'bucerra':
      return { sex: 'hembra', stageIndex: 0 };
    case 'becerro':
      return { sex: explicitSex === 'hembra' ? 'hembra' : 'macho', stageIndex: 0 };
    case 'bucerro':
      return { sex: 'macho', stageIndex: 0 };
    case 'becerro / becerra':
    case 'bucerro / bucerra':
      return { sex: fallbackSex, stageIndex: 0 };
    case 'mauta':
      return { sex: 'hembra', stageIndex: 1 };
    case 'maute':
      return { sex: 'macho', stageIndex: 1 };
    case 'mauta_maute':
    case 'mauta / maute':
      return { sex: fallbackSex, stageIndex: 1 };
    case 'novilla':
    case 'bubilla':
    case 'búfala joven':
    case 'bufala joven':
      return { sex: 'hembra', stageIndex: 2 };
    case 'novillo':
    case 'bubillo':
    case 'torete':
      return { sex: 'macho', stageIndex: 2 };
    case 'vaca':
    case 'búfala':
    case 'bufala':
      return { sex: 'hembra', stageIndex: 3 };
    case 'toro':
    case 'búfalo':
    case 'bufalo':
      return { sex: 'macho', stageIndex: 3 };
    default:
      return { sex: fallbackSex, stageIndex: 3 };
  }
}

export function getNextInventorySnNumber(animals: InventoryRecord[]): number {
  let maxSn = 0;
  for (const animal of animals) {
    if (animal.idType === 'sn') {
      const n = parseInt(animal.idValue, 10);
      if (!Number.isNaN(n) && n > maxSn) {
        maxSn = n;
      }
    }
  }
  return maxSn + 1;
}

export function findDuplicateInventoryAnimal(
  animals: InventoryRecord[],
  idType: IdType,
  idValue: string,
  ignoreId?: string | null
): InventoryRecord | undefined {
  const cleanVal = idValue.trim();
  if (!cleanVal) return undefined;
  return animals.find(
    (a) =>
      a.id !== ignoreId &&
      a.idType === idType &&
      a.idValue.trim() === cleanVal
  );
}

export function sortInventoryForReport(animals: InventoryRecord[]): InventoryRecord[] {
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
      return a.idValue.localeCompare(b.idValue, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    }
    if (a.idType !== b.idType) {
      return a.idType === 'chip' ? -1 : 1;
    }
    return a.createdAt - b.createdAt;
  });
}

export function sortInventoryRecords(
  animals: InventoryRecord[],
  order: InventoryExportSortOrder = 'chip_asc'
): InventoryRecord[] {
  if (order === 'pass') {
    return [...animals].sort((a, b) => a.createdAt - b.createdAt);
  }
  return sortInventoryForReport(animals);
}

export function calculateInventoryStatistics(
  animals: InventoryRecord[],
  species: Species
): InventoryStatistics {
  const total = animals.length;
  const sexes: readonly InventorySex[] = ['hembra', 'macho'];

  const byCategory: InventoryCategoryStat[] = [];
  for (const sex of sexes) {
    for (const stageIndex of STAGE_INDICES) {
      const count = animals.filter(
        (a) => a.sex === sex && a.stageIndex === stageIndex
      ).length;
      byCategory.push({
        sex,
        stageIndex,
        label: getStageLabel(species, sex, stageIndex),
        count,
        pct: total > 0 ? (count / total) * 100 : 0,
      });
    }
  }

  const femaleCount = byCategory
    .filter((c) => c.sex === 'hembra')
    .reduce((acc, c) => acc + c.count, 0);
  const maleCount = byCategory
    .filter((c) => c.sex === 'macho')
    .reduce((acc, c) => acc + c.count, 0);

  const femalePct = total > 0 ? (femaleCount / total) * 100 : 0;
  const malePct = total > 0 ? (maleCount / total) * 100 : 0;

  return {
    total,
    femaleCount,
    femalePct,
    maleCount,
    malePct,
    byCategory,
  };
}
