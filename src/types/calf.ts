import type { ModuleClosureData } from './vet';

export type CalfSex = 'Hembra' | 'Macho';

export interface CalfRecord {
  id: string;
  motherChipId: string;
  motherIsManual: boolean;
  motherIsNoId: boolean;
  calfChipId: string;
  calfIsManual: boolean;
  calfIsNoId: boolean;
  calfSex: CalfSex;
  notes?: string;
  timestamp: string;
}

export interface CalfSessionState {
  records: CalfRecord[];
  autoSave: boolean;
  soundEnabled?: boolean;
  closure: ModuleClosureData;
}

export interface CalfStatistics {
  totalPairs: number;
  femaleCount: number;
  maleCount: number;
  femalePercent: number;
  malePercent: number;
  uniqueMothers: number;
  twinsCount: number;
}

export type CalfExportSortOrder = 'pass' | 'mother_chip_asc' | 'calf_chip_asc';
