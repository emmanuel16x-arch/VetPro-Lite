import type { IdType, ModuleClosureData } from './vet';

export type InventorySex = 'hembra' | 'macho';
export type InventoryStageIndex = 0 | 1 | 2 | 3;

export interface InventoryRecord {
  id: string;
  idType: IdType;
  idValue: string;
  sex: InventorySex;
  stageIndex: InventoryStageIndex;
  /** Etiqueta resuelta para lectura/exportación según species (ej. 'Vaca', 'Bubillo', 'Maute') */
  categoryLabel: string;
  note: string;
  createdAt: number;
}

export interface InventorySettings {
  soundEnabled: boolean;
  burstMode: boolean;
  /** Plantilla fijada en memoria cuando se activa Modo Rápido / Ráfaga */
  lockedSex: InventorySex | null;
  lockedStageIndex: InventoryStageIndex | null;
}

export interface InventorySessionState {
  animals: InventoryRecord[];
  settings: InventorySettings;
  closure?: ModuleClosureData;
}

export interface InventoryCategoryStat {
  sex: InventorySex;
  stageIndex: InventoryStageIndex;
  label: string;
  count: number;
  pct: number;
}

export interface InventoryStatistics {
  total: number;
  femaleCount: number;
  femalePct: number;
  maleCount: number;
  malePct: number;
  byCategory: InventoryCategoryStat[];
}

export type InventoryExportSortOrder = 'pass' | 'chip_asc';
