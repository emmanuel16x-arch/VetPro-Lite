import test from 'node:test';
import assert from 'node:assert/strict';
import type { WeightRecord } from '../types/weight';
import {
  calculateWeightExtremes,
  calculateWeightStatistics,
  findDuplicateWeightRecord,
  formatWeightRecordIdPDF,
  formatWeightRecordIdUI,
  getNextWeightSnNumber,
  parseWeightKgInput,
  sortWeightRecords,
} from './weightLogic';
import {
  WEIGHT_STORAGE_KEY,
  clearWeightState,
  createInitialWeightState,
  loadWeightState,
  saveWeightState,
} from './weightStorage';
import { STORAGE_KEY } from './storage';
import { INVENTORY_STORAGE_KEY } from './inventoryStorage';

test('weight statistics compute KPIs, sex comparison, and exact range buckets', () => {
  const records: WeightRecord[] = [
    { id: '1', chipId: '100001', isManual: false, isNoId: false, sex: 'Hembra', weightKg: 210, timestamp: 1 },
    { id: '2', chipId: '100002', isManual: false, isNoId: false, sex: 'Hembra', weightKg: 250, timestamp: 2 },
    { id: '3', chipId: '45', isManual: true, isNoId: false, sex: 'Macho', weightKg: 350, timestamp: 3 },
    { id: '4', chipId: '1', isManual: false, isNoId: true, sex: 'Macho', weightKg: 450, timestamp: 4 },
    { id: '5', chipId: '100003', isManual: false, isNoId: false, sex: 'Macho', weightKg: 500, timestamp: 5 },
  ];

  const stats = calculateWeightStatistics(records);
  assert.equal(stats.totalCabezas, 5);
  assert.equal(stats.pesoTotalKg, 1760);
  assert.equal(stats.pesoPromedioKg, 352);
  assert.equal(stats.pesoMinKg, 210);
  assert.equal(stats.pesoMaxKg, 500);

  const hembras = stats.resumenPorSexo.find((s) => s.sex === 'Hembra');
  const machos = stats.resumenPorSexo.find((s) => s.sex === 'Macho');
  assert.equal(hembras?.count, 2);
  assert.equal(hembras?.pct, 40);
  assert.equal(hembras?.totalKg, 460);
  assert.equal(hembras?.avgKg, 230);
  assert.equal(machos?.count, 3);
  assert.equal(machos?.pct, 60);
  assert.equal(machos?.totalKg, 1300);

  const lt250 = stats.distribucionPorRangos.find((b) => b.key === 'lt_250');
  const r250_350 = stats.distribucionPorRangos.find((b) => b.key === '250_350');
  const r350_450 = stats.distribucionPorRangos.find((b) => b.key === '350_450');
  const gt450 = stats.distribucionPorRangos.find((b) => b.key === 'gt_450');
  assert.equal(lt250?.count, 1); // 210
  assert.equal(r250_350?.count, 1); // 250
  assert.equal(r350_450?.count, 2); // 350, 450
  assert.equal(gt450?.count, 1); // 500
});

test('weight sorting, SN increment, duplicate check, and kg parsing work accurately', () => {
  const records: WeightRecord[] = [
    { id: '1', chipId: '100', isManual: true, isNoId: false, sex: 'Macho', weightKg: 320, timestamp: 10 },
    { id: '2', chipId: '2', isManual: false, isNoId: true, sex: 'Hembra', weightKg: 480, timestamp: 20 },
  ];

  assert.equal(getNextWeightSnNumber(records), 3);
  assert.equal(findDuplicateWeightRecord(records, 'manual', '100')?.id, '1');
  assert.equal(findDuplicateWeightRecord(records, 'manual', '100', '1'), undefined);
  assert.equal(findDuplicateWeightRecord(records, 'chip', '100'), undefined);

  assert.equal(formatWeightRecordIdUI(records[0]), 'S/chip 100');
  assert.equal(formatWeightRecordIdPDF(records[1]), 'S/N #2');

  const byPass = sortWeightRecords(records, 'pass');
  assert.deepEqual(byPass.map((r) => r.id), ['1', '2']);
  const byWeightDesc = sortWeightRecords(records, 'weight_desc');
  assert.deepEqual(byWeightDesc.map((r) => r.id), ['2', '1']);

  const mixedChips: WeightRecord[] = [
    { id: 'c100', chipId: '100', isManual: false, isNoId: false, sex: 'Macho', weightKg: 300, timestamp: 1 },
    { id: 'sn1', chipId: '1', isManual: false, isNoId: true, sex: 'Hembra', weightKg: 400, timestamp: 2 },
    { id: 'c2', chipId: '2', isManual: true, isNoId: false, sex: 'Hembra', weightKg: 250, timestamp: 3 },
    { id: 'c10', chipId: '10', isManual: false, isNoId: false, sex: 'Macho', weightKg: 350, timestamp: 4 },
    { id: 'sn2', chipId: '2', isManual: false, isNoId: true, sex: 'Macho', weightKg: 420, timestamp: 5 },
  ];
  const byChipAsc = sortWeightRecords(mixedChips, 'chip_asc');
  assert.deepEqual(
    byChipAsc.map((r) => r.id),
    ['c2', 'c10', 'c100', 'sn1', 'sn2']
  );

  assert.equal(parseWeightKgInput('385,5'), 385.5);
  assert.equal(parseWeightKgInput('0'), null);
  assert.equal(parseWeightKgInput('abc'), null);

  const extremes = calculateWeightExtremes(mixedChips, 5);
  assert.deepEqual(
    extremes.topHeavy.map((r) => r.id),
    ['sn2', 'sn1', 'c10']
  );
  assert.deepEqual(
    extremes.bottomLight.map((r) => r.id),
    ['c2', 'c100']
  );

  const eightHead: WeightRecord[] = [
    { id: 'w1', chipId: '1', isManual: false, isNoId: false, sex: 'Macho', weightKg: 510, timestamp: 1 },
    { id: 'w2', chipId: '2', isManual: false, isNoId: false, sex: 'Macho', weightKg: 490, timestamp: 2 },
    { id: 'w3', chipId: '3', isManual: false, isNoId: false, sex: 'Macho', weightKg: 460, timestamp: 3 },
    { id: 'w4', chipId: '4', isManual: false, isNoId: false, sex: 'Macho', weightKg: 440, timestamp: 4 },
    { id: 'w5', chipId: '5', isManual: false, isNoId: false, sex: 'Hembra', weightKg: 420, timestamp: 5 },
    { id: 'w6', chipId: '6', isManual: false, isNoId: false, sex: 'Hembra', weightKg: 310, timestamp: 6 },
    { id: 'w7', chipId: '7', isManual: false, isNoId: false, sex: 'Hembra', weightKg: 230, timestamp: 7 },
    { id: 'w8', chipId: '8', isManual: false, isNoId: false, sex: 'Hembra', weightKg: 195, timestamp: 8 },
  ];
  const eightExtremes = calculateWeightExtremes(eightHead, 5);
  assert.deepEqual(
    eightExtremes.topHeavy.map((r) => r.id),
    ['w1', 'w2', 'w3', 'w4', 'w5']
  );
  assert.deepEqual(
    eightExtremes.bottomLight.map((r) => r.id),
    ['w8', 'w7', 'w6']
  );
});

test('weight storage stays strictly isolated from V1 Palpación and V2 Inventario', () => {
  assert.equal(WEIGHT_STORAGE_KEY, 'vetpro_lite_weight_session_v2');
  assert.notEqual(WEIGHT_STORAGE_KEY, STORAGE_KEY);
  assert.notEqual(WEIGHT_STORAGE_KEY, INVENTORY_STORAGE_KEY);

  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };

  store.set(STORAGE_KEY, JSON.stringify({ session: { farmName: 'V1 Intacta' }, animals: [{ id: 'a1' }] }));
  store.set(INVENTORY_STORAGE_KEY, JSON.stringify({ animals: [{ id: 'i1' }] }));

  const init = createInitialWeightState();
  assert.equal(init.records.length, 0);
  assert.equal(init.closure.generalNotes, '');

  saveWeightState({
    records: [
      {
        id: 'w1',
        chipId: '264754',
        isManual: false,
        isNoId: false,
        sex: 'Macho',
        weightKg: 412.5,
        notes: 'Lote ceba',
        timestamp: 100,
      },
    ],
    closure: {
      treatments: [{ id: 't1', product: 'Ivermectina', doseCc: 8, targetGroup: 'Todo el lote' }],
      recommendations: ['Apartar > 450 kg'],
      generalNotes: 'Buena balanza',
    },
    settings: {
      soundEnabled: true,
      fixedMode: true,
      lockedSex: 'Macho',
    },
  });

  const loaded = loadWeightState();
  assert.equal(loaded.records.length, 1);
  assert.equal(loaded.records[0].weightKg, 412.5);
  assert.equal(loaded.closure.treatments.length, 1);
  assert.equal(loaded.closure.generalNotes, 'Buena balanza');
  assert.equal(loaded.settings.fixedMode, true);
  assert.equal(loaded.settings.lockedSex, 'Macho');

  const cleared = clearWeightState();
  assert.equal(cleared.records.length, 0);
  assert.equal(store.get(WEIGHT_STORAGE_KEY), undefined);
  assert.ok(store.get(STORAGE_KEY)?.includes('V1 Intacta'));
  assert.ok(store.get(INVENTORY_STORAGE_KEY)?.includes('i1'));
});
