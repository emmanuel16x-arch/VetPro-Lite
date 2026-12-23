import test from 'node:test';
import assert from 'node:assert/strict';
import type { MilkEntry } from '../types/milk';
import {
  calculateMilkAlerts,
  calculateMilkStatistics,
  consolidateMilkRecords,
  findShiftMilkEntry,
  getNextMilkSnNumber,
  parseMilkKgInput,
  sortConsolidatedMilkRows,
  upsertMilkEntry,
} from './milkLogic';
import { MILK_STORAGE_KEY, clearMilkState, loadMilkState, saveMilkState } from './milkStorage';

function makeEntry(
  id: string,
  chipId: string,
  shift: 'AM' | 'PM',
  kg: number,
  opts: Partial<MilkEntry> = {}
): MilkEntry {
  return {
    id,
    chipId,
    isManual: false,
    isNoId: false,
    shift,
    kg,
    notes: '',
    timestamp: `2026-12-23T0${shift === 'AM' ? '6' : '16'}:00:00.000Z`,
    ...opts,
  };
}

test('consolidateMilkRecords merges AM and PM entries by normalized chipId without merging S/N', () => {
  const entries: MilkEntry[] = [
    makeEntry('1', '  264754 ', 'AM', 8.5, { notes: 'Ordeño limpio' }),
    makeEntry('2', '1', 'AM', 4.0, { isNoId: true }),
    makeEntry('3', '264754', 'PM', 6.0, { notes: 'Tarde normal' }),
    makeEntry('4', '2', 'PM', 5.5, { isNoId: true }),
    makeEntry('5', 'A12 ', 'AM', 10.0, { isManual: true }),
    makeEntry('6', 'a12', 'AM', 11.2, { isManual: true, notes: 'Recalculado' }),
  ];

  const rows = consolidateMilkRecords(entries);
  assert.equal(rows.length, 4);

  const chip264754 = rows[0];
  assert.equal(chip264754.amKg, 8.5);
  assert.equal(chip264754.pmKg, 6.0);
  assert.equal(chip264754.totalKg, 14.5);
  assert.equal(chip264754.notes, 'Ordeño limpio · Tarde normal');

  // S/N records remain completely independent
  assert.equal(rows[1].isNoId, true);
  assert.equal(rows[1].amKg, 4.0);
  assert.equal(rows[1].pmKg, null);
  assert.equal(rows[1].totalKg, 4.0);

  assert.equal(rows[2].isNoId, true);
  assert.equal(rows[2].amKg, null);
  assert.equal(rows[2].pmKg, 5.5);
  assert.equal(rows[2].totalKg, 5.5);

  // Same-shift re-entry updates value rather than duplicating
  assert.equal(rows[3].amKg, 11.2);
  assert.equal(rows[3].totalKg, 11.2);
  assert.equal(rows[3].notes, 'Recalculado');
});

test('calculateMilkStatistics computes accurate totals, averages, extremes, and shift counts', () => {
  const rows = consolidateMilkRecords([
    makeEntry('1', '100001', 'AM', 8.0),
    makeEntry('2', '100001', 'PM', 6.0), // total 14.0 (both)
    makeEntry('3', '100002', 'AM', 10.0), // total 10.0 (AM only)
    makeEntry('4', '100003', 'PM', 4.0), // total 4.0 (PM only)
  ]);

  const stats = calculateMilkStatistics(rows);
  assert.equal(stats.totalAnimals, 3);
  assert.equal(stats.totalAmKg, 18.0);
  assert.equal(stats.totalPmKg, 10.0);
  assert.equal(stats.totalMilkKg, 28.0);
  assert.equal(stats.avgTotalKg, 9.3);
  assert.equal(stats.avgAmKg, 9.0);
  assert.equal(stats.avgPmKg, 5.0);
  assert.equal(stats.maxTotalKg, 14.0);
  assert.equal(stats.minTotalKg, 4.0);
  assert.equal(stats.animalsWithBothShifts, 1);
  assert.equal(stats.animalsOnlyAm, 1);
  assert.equal(stats.animalsOnlyPm, 1);

  const alerts = calculateMilkAlerts(rows, stats);
  assert.deepEqual(
    alerts.missingShiftRows.map((r) => r.chipId),
    ['100002', '100003']
  );
  assert.equal(alerts.lowThresholdKg, 5.6);
  assert.deepEqual(
    alerts.lowProductionRows.map((r) => r.chipId),
    ['100003']
  );
});

test('upsertMilkEntry updates existing same-shift chipId while keeping S/N and opposite shift separate', () => {
  let entries: MilkEntry[] = [];
  entries = upsertMilkEntry(entries, makeEntry('1', '264754', 'AM', 7.5, { notes: 'OK' }));
  entries = upsertMilkEntry(entries, makeEntry('2', '264754', 'AM', 8.0, { notes: 'Ajuste' }));
  entries = upsertMilkEntry(entries, makeEntry('3', '264754', 'PM', 5.5));
  entries = upsertMilkEntry(entries, makeEntry('4', '1', 'AM', 3.0, { isNoId: true }));
  entries = upsertMilkEntry(entries, makeEntry('5', '2', 'PM', 3.5, { isNoId: true }));

  assert.equal(entries.length, 4);
  assert.equal(entries[0].kg, 8.0);
  assert.equal(entries[0].notes, 'OK · Ajuste');
  assert.equal(getNextMilkSnNumber(entries), 3);
  assert.equal(findShiftMilkEntry(entries, ' 264754 ', 'AM')?.kg, 8.0);
  assert.equal(parseMilkKgInput('12,45'), 12.5);
  assert.equal(parseMilkKgInput('-2'), null);

  const sorted = sortConsolidatedMilkRows(consolidateMilkRecords(entries), 'total_desc');
  assert.equal(sorted[0].chipId, '264754');
  assert.equal(sorted[0].totalKg, 13.5);

  const mixedRows = consolidateMilkRecords([
    makeEntry('a', '100', 'AM', 6.0),
    makeEntry('b', '1', 'AM', 4.0, { isNoId: true }),
    makeEntry('c', '2', 'AM', 8.0, { isManual: true }),
    makeEntry('d', '10', 'PM', 5.0),
  ]);
  const sortedByChip = sortConsolidatedMilkRows(mixedRows, 'chip_asc');
  assert.deepEqual(
    sortedByChip.map((r) => `${r.isNoId ? 'SN-' : ''}${r.chipId}`),
    ['2', '10', '100', 'SN-1']
  );
});

test('milkStorage uses isolated vetpro_lite_milk_session_v3 key without touching V1/V2 keys', () => {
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

    const state = loadMilkState();
    assert.equal(state.activeShift, 'AM');
    state.activeShift = 'PM';
    state.entries.push(makeEntry('1', '264754', 'AM', 9.0));
    state.closure.generalNotes = 'Ordeño normal';
    saveMilkState(state);

    assert.ok(store.get(MILK_STORAGE_KEY));
    const reloaded = loadMilkState();
    assert.equal(reloaded.activeShift, 'PM');
    assert.equal(reloaded.entries.length, 1);
    assert.equal(reloaded.closure.generalNotes, 'Ordeño normal');

    clearMilkState();
    assert.equal(store.get(MILK_STORAGE_KEY), undefined);
    assert.equal(store.get('vetpro_lite_active_session_v1'), '{"v1":true}');
    assert.equal(store.get('vetpro_lite_inventory_session_v2'), '{"v2Inv":true}');
    assert.equal(store.get('vetpro_lite_weight_session_v2'), '{"v2Weight":true}');
  } finally {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
});
