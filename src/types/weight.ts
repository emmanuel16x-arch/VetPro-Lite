import type { ModuleClosureData } from './vet';

export type WeightSex = 'Hembra' | 'Macho';

export interface WeightRecord {
  id: string;
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
  sex: WeightSex;
  weightKg: number;
  notes?: string;
  timestamp: number;
}

export interface WeightSettings {
  soundEnabled: boolean;
  fixedMode: boolean;
  lockedSex: WeightSex | null;
}

export interface WeightSessionState {
  records: WeightRecord[];
  closure: ModuleClosureData;
  settings: WeightSettings;
}

export interface WeightSexSummary {
  sex: WeightSex;
  count: number;
  pct: number;
  totalKg: number;
  avgKg: number;
}

export interface WeightRangeBucket {
  key: 'lt_250' | '250_350' | '350_450' | 'gt_450';
  label: string;
  count: number;
  pct: number;
}

export interface WeightStatistics {
  totalCabezas: number;
  pesoTotalKg: number;
  pesoPromedioKg: number;
  pesoMinKg: number;
  pesoMaxKg: number;
  resumenPorSexo: WeightSexSummary[];
  distribucionPorRangos: WeightRangeBucket[];
}

export type WeightExportSortOrder = 'pass' | 'weight_desc' | 'chip_asc';
