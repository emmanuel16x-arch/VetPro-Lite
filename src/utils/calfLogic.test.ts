import test from 'node:test';
import assert from 'node:assert/strict';
import type { CalfRecord } from '../types/calf';
import {
  calculateCalfStatistics,
  findDuplicateCalfChip,
  getCalfSexSpeciesLabel,
  getNextCalfSnNumber,
  getNextMotherSnNumber,
  hasRegisteredMotherChip,
  sortCalfRecords,
} from './calfLogic';
import { CALF_STORAGE_KEY, clearCalfState, loadCalfState, saveCalfState } from './calfStorage';

function makePair(
  id: string,
  motherChipId: string,
  calfChipId: string,
  calfSex: 'Hembra' | 'Macho',
  opts: Partial<CalfRecord> = {}
): CalfRecord {
  return {
    id,
    motherChipId,
    motherIsManual: false,
    motherIsNoId: false,
    calfChipId,
    calfIsManual: false,
    calfIsNoId: false,
    calfSex,
    notes: '',
    timestamp: '2026-12-23T08:00:00.000Z',
    ...opts,
  };
}

test('calculateCalfStatistics tracks twins per motherChipId while ignoring S/N mothers', () => {
  const records: CalfRecord[] = [
    makePair('1', '264754', '900001', 'Hembra'),
    makePair('2', ' 264754 ', '900002', 'Macho'), // same mother -> 1 twin mother
    makePair('3', '1', '900003', 'Hembra', { motherIsNoId: true }),
    makePair('4', '1', '900004', 'Macho', { motherIsNoId: true }), // S/N mothers ignored in twins/unique
    makePair('5', '300111', '1', 'Hembra', { calfIsNoId: true }),
  ];

  const stats = calculateCalfStatistics(records);
  assert.equal(stats.totalPairs, 5);
  assert.equal(stats.femaleCount, 3);
  assert.equal(stats.maleCount, 2);
  assert.equal(stats.femalePercent, 60);
  assert.equal(stats.malePercent, 40);
  assert.equal(stats.uniqueMothers, 2); // 264754 and 300111
  assert.equal(stats.twinsCount, 1); // 264754 has 2 calves
});

test('hasRegisteredMotherChip allows twins while ignoring S/N mothers and supports species labels', () => {
  const records: CalfRecord[] = [
    makePair('1', '264754', '900001', 'Hembra'),
    makePair('2', '1', '1', 'Macho', { motherIsNoId: true, calfIsNoId: true }),
  ];

  assert.equal(hasRegisteredMotherChip(records, 'chip', '264754'), true);
  assert.equal(hasRegisteredMotherChip(records, 'sn', '1'), false);
  assert.equal(findDuplicateCalfChip(records, 'chip', '900001')?.id, '1');
  assert.equal(getNextMotherSnNumber(records), 2);
  assert.equal(getNextCalfSnNumber(records), 2);

  assert.equal(getCalfSexSpeciesLabel('Hembra', 'bovino'), 'Becerra');
  assert.equal(getCalfSexSpeciesLabel('Macho', 'bovino', true), 'Becerros');
  assert.equal(getCalfSexSpeciesLabel('Hembra', 'bufalino'), 'Bucerra');
  assert.equal(getCalfSexSpeciesLabel('Macho', 'bufalino', true), 'Bucerros');
});

test('sortCalfRecords supports pass, mother_chip_asc, and calf_chip_asc with S/N last', () => {
  const records: CalfRecord[] = [
    makePair('p1', '100', '10', 'Hembra'),
    makePair('p2', '1', '200', 'Macho', { motherIsNoId: true }),
    makePair('p3', '2', '1', 'Hembra', { calfIsNoId: true }),
    makePair('p4', '10', '2', 'Macho'),
  ];

  assert.deepEqual(
    sortCalfRecords(records, 'pass').map((r) => r.id),
    ['p1', 'p2', 'p3', 'p4']
  );
  assert.deepEqual(
    sortCalfRecords(records, 'mother_chip_asc').map((r) => r.id),
    ['p3', 'p4', 'p1', 'p2']
  );
  assert.deepEqual(
    sortCalfRecords(records, 'calf_chip_asc').map((r) => r.id),
    ['p4', 'p1', 'p2', 'p3']
  );
});

test('calfStorage uses isolated vetpro_lite_calf_session_v3 without touching the other 4 keys', () => {
  const store = new Map<string, string>();
  const originalWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };

  try {
    store.set('vetpro_lite_active_session_v1', '{"v1":true}');
    store.set('vetpro_lite_inventory_session_v2', '{"v2Inv":true}');
    store.set('vetpro_lite_weight_session_v2', '{"v2Weight":true}');
    store.set('vetpro_lite_milk_session_v3', '{"v3Milk":true}');

    const state = loadCalfState();
    assert.equal(state.autoSave, true);
    state.autoSave = false;
    state.records.push(makePair('1', '264754', '900001', 'Hembra'));
    state.closure.generalNotes = 'Parto asistido';
    saveCalfState(state);

    assert.ok(store.get(CALF_STORAGE_KEY));
    const reloaded = loadCalfState();
    assert.equal(reloaded.autoSave, false);
    assert.equal(reloaded.records.length, 1);
    assert.equal(reloaded.closure.generalNotes, 'Parto asistido');

    clearCalfState();
    assert.equal(store.get(CALF_STORAGE_KEY), undefined);
    assert.equal(store.get('vetpro_lite_active_session_v1'), '{"v1":true}');
    assert.equal(store.get('vetpro_lite_inventory_session_v2'), '{"v2Inv":true}');
    assert.equal(store.get('vetpro_lite_weight_session_v2'), '{"v2Weight":true}');
    assert.equal(store.get('vetpro_lite_milk_session_v3'), '{"v3Milk":true}');
  } finally {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
});
