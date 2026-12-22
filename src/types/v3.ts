import type { IdType } from './vet';

export interface MilkWeightRecord {
  id: string;
  idType: IdType;
  idValue: string;
  amLiters?: number;
  pmLiters?: number;
  totalLiters: number;
  daysInMilk?: number;
  note: string;
  createdAt: number;
}

export interface CalfPairRecord {
  id: string;
  motherIdType: IdType;
  motherIdValue: string;
  calfIdType: IdType;
  calfIdValue: string;
  birthDate: string;
  calfSex: 'hembra' | 'macho';
  birthWeightKg?: number;
  coatColor?: string;
  note: string;
  createdAt: number;
}
