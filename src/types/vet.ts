export type Species = 'bovino' | 'bufalino';

export type IdType = 'chip' | 'manual' | 'sn';

export type ReproStatus = 'prenada' | 'vacia';

export type EmptyStructure = 'F5' | 'F10' | 'CL' | 'Quiste';

export type OvarySide = 'OI' | 'OD';

export type TreatmentTargetGroup =
  | 'Todo el lote'
  | 'Animales vacíos'
  | 'Animales preñados'
  | 'Baja condición corporal'
  | 'Hembras'
  | 'Machos';

export type ActivityModule = 'palpacion' | 'inventario' | 'pesaje' | 'leche' | 'crias';

export interface SessionInfo {
  species: Species;
  farmName: string;
  ownerName: string;
  lotName: string;
  date: string; // YYYY-MM-DD
  started: boolean;
  activeModule?: ActivityModule;
}

export interface AnimalRecord {
  id: string; // unique UUID/record key
  idType: IdType;
  idValue: string; // e.g. '264754', '564478', or '1' (for S/N #1)
  status: ReproStatus;
  gestationMonths?: number; // e.g. 1, 1.5, 2, ...
  fpp?: string; // YYYY-MM-DD
  structure?: EmptyStructure;
  ovary?: OvarySide;
  cc: number; // e.g. 3.4
  note: string;
  createdAt: number;
}

export interface TreatmentRecord {
  id: string;
  product: string;
  doseCc: number;
  targetGroup: TreatmentTargetGroup;
}

export interface ModuleClosureData {
  treatments: TreatmentRecord[];
  recommendations: string[];
  generalNotes: string;
}

export interface VetSessionState {
  session: SessionInfo;
  animals: AnimalRecord[];
  treatments: TreatmentRecord[];
  recommendations: string[];
  generalNotes?: string;
  settings: {
    soundEnabled: boolean;
    autoAdvance: boolean;
  };
}

export interface CaptureDraft {
  idType: IdType | null;
  idValue: string;
  status: ReproStatus | null;
  gestationMonths: number | null;
  structure: EmptyStructure | null;
  ovary: OvarySide | null;
  ccInt: number | null; // 2 | 3 | 4
  ccDec: number | null; // 0 | 0.2 | 0.4 | 0.6 | 0.8
  note: string;
}

export interface SessionStatistics {
  total: number;
  pregnantCount: number;
  pregnantPct: number;
  emptyCount: number;
  emptyPct: number;
  avgGestationMonths: number;
  avgCCAll: number;
  avgCCPregnant: number;
  avgCCEmpty: number;
  cyclingEmptyCount: number;
  cyclingEmptyPct: number;
  anestrusEmptyCount: number;
  lowCCCount: number;
  lowCCPct: number;
  lowCCAnimals: AnimalRecord[];
  pregnantByMonth: Array<{ month: number; label: string; count: number }>;
  emptyByStructure: Array<{ structure: EmptyStructure; count: number; pctOfEmpty: number }>;
  executiveSummaryText: string;
}
