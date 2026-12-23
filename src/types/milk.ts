import type { ModuleClosureData } from './vet';

export type MilkShift = 'AM' | 'PM';

export interface MilkEntry {
  id: string;
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
  shift: MilkShift;
  kg: number;
  notes?: string;
  timestamp: string;
}

export interface ConsolidatedMilkRow {
  id: string;
  chipId: string;
  isManual: boolean;
  isNoId: boolean;
  amKg: number | null;
  pmKg: number | null;
  totalKg: number;
  notes?: string;
  firstTimestamp: string;
}

export type MilkExportSortOrder = 'pass' | 'total_desc' | 'chip_asc';

export interface MilkProductionAlerts {
  missingShiftRows: ConsolidatedMilkRow[];
  lowProductionRows: ConsolidatedMilkRow[];
  lowThresholdKg: number;
}

export interface MilkSessionState {
  entries: MilkEntry[];
  activeShift: MilkShift;
  soundEnabled?: boolean;
  closure: ModuleClosureData;
}

export interface MilkStatistics {
  totalAnimals: number;
  totalMilkKg: number;
  totalAmKg: number;
  totalPmKg: number;
  avgTotalKg: number;
  avgAmKg: number;
  avgPmKg: number;
  maxTotalKg: number;
  minTotalKg: number;
  animalsWithBothShifts: number;
  animalsOnlyAm: number;
  animalsOnlyPm: number;
}
