import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFPP,
  calculateSessionStatistics,
  createEmptyDraft,
  extractRfidLast6,
  findDuplicateAnimal,
  formatAnimalIdPDF,
  formatDateDisplay,
  formatDateMaskDMY,
  getGestationMonthsOptions,
  getNextSnNumber,
  hasUnsavedClinicalProgress,
  isCaptureComplete,
  parseDMYToISO,
  recalculateAnimalsForSession,
  sortAnimalsAscendingForReport,
} from './vetLogic';
import type { AnimalRecord } from '../types/vet';

test('extractRfidLast6 strips non-numeric characters and keeps last 6 digits', () => {
  assert.equal(extractRfidLast6('982000412264754'), '264754');
  assert.equal(extractRfidLast6('  ID: 982-000-412-264754 \r\n'), '264754');
  assert.equal(extractRfidLast6('1234'), '1234');
  assert.equal(extractRfidLast6('ABC'), '');
});

test('getGestationMonthsOptions includes 10m only for Bufalino', () => {
  const bov = getGestationMonthsOptions('bovino');
  const buf = getGestationMonthsOptions('bufalino');
  assert.equal(bov.includes(10), false);
  assert.equal(buf.includes(10), true);
  assert.equal(bov[bov.length - 1], 9);
  assert.equal(buf[buf.length - 1], 10);
});

test('calculateFPP adds 283 days (Bovino) or 310 days (Bufalino) minus elapsed gestation days', () => {
  // 2026-01-01 + (283 - 90 = 193 days) => 2026-07-13
  assert.equal(calculateFPP('2026-01-01', 'bovino', 3), '2026-07-13');
  // 2026-01-01 + (310 - 300 = 10 days) => 2026-01-11
  assert.equal(calculateFPP('2026-01-01', 'bufalino', 10), '2026-01-11');
});

test('isCaptureComplete validates all 3 pillars regardless of field order', () => {
  const draft = createEmptyDraft();
  assert.equal(isCaptureComplete(draft), false);

  // Start with CC first, then diagnosis, then ID
  draft.ccInt = 3;
  draft.ccDec = 0.4;
  assert.equal(isCaptureComplete(draft), false);

  draft.status = 'prenada';
  draft.gestationMonths = 4;
  assert.equal(isCaptureComplete(draft), false);

  draft.idType = 'chip';
  draft.idValue = '264754';
  assert.equal(isCaptureComplete(draft), true);

  // Empty status requires both structure and ovary
  const emptyDraft = createEmptyDraft();
  emptyDraft.idType = 'manual';
  emptyDraft.idValue = '564478';
  emptyDraft.ccInt = 2;
  emptyDraft.ccDec = 0; // .0 is valid!
  emptyDraft.status = 'vacia';
  emptyDraft.structure = 'CL';
  assert.equal(isCaptureComplete(emptyDraft), false);
  emptyDraft.ovary = 'OD';
  assert.equal(isCaptureComplete(emptyDraft), true);
});

test('hasUnsavedClinicalProgress detects partial diagnosis or CC entry', () => {
  const draft = createEmptyDraft();
  draft.idType = 'chip';
  draft.idValue = '111222';
  assert.equal(hasUnsavedClinicalProgress(draft), false);

  draft.status = 'vacia';
  assert.equal(hasUnsavedClinicalProgress(draft), true);
});

test('duplicate detection and S/N increment work accurately', () => {
  const animals: AnimalRecord[] = [
    {
      id: 'r1',
      idType: 'chip',
      idValue: '264754',
      status: 'prenada',
      gestationMonths: 3,
      fpp: '2026-07-13',
      cc: 3.4,
      note: '',
      createdAt: 1,
    },
    {
      id: 'r2',
      idType: 'sn',
      idValue: '2',
      status: 'vacia',
      structure: 'CL',
      ovary: 'OI',
      cc: 2.8,
      note: '',
      createdAt: 2,
    },
  ];

  assert.equal(getNextSnNumber(animals), '3');
  assert.equal(findDuplicateAnimal(animals, 'chip', '264754')?.id, 'r1');
  assert.equal(findDuplicateAnimal(animals, 'chip', '264754', 'r1'), undefined);
  assert.equal(findDuplicateAnimal(animals, 'manual', '264754'), undefined);
});

test('sortAnimalsAscendingForReport sorts numeric IDs ascending and places S/N at end', () => {
  const animals: AnimalRecord[] = [
    { id: '1', idType: 'sn', idValue: '2', status: 'vacia', structure: 'F5', ovary: 'OI', cc: 2.6, note: '', createdAt: 1 },
    { id: '2', idType: 'manual', idValue: '564478', status: 'vacia', structure: 'CL', ovary: 'OD', cc: 3.0, note: '', createdAt: 2 },
    { id: '3', idType: 'chip', idValue: '100200', status: 'prenada', gestationMonths: 2, cc: 3.2, note: '', createdAt: 3 },
    { id: '4', idType: 'sn', idValue: '1', status: 'prenada', gestationMonths: 5, cc: 3.6, note: '', createdAt: 4 },
    { id: '5', idType: 'chip', idValue: '264754', status: 'prenada', gestationMonths: 3, cc: 3.4, note: '', createdAt: 5 },
  ];

  const sorted = sortAnimalsAscendingForReport(animals);
  assert.deepEqual(
    sorted.map((a) => formatAnimalIdPDF(a.idType, a.idValue)),
    ['100200', '264754', 'S/chip 564478', 'S/N #1', 'S/N #2']
  );
});

test('calculateSessionStatistics computes percentages, averages, and executive summary', () => {
  const animals: AnimalRecord[] = [
    { id: '1', idType: 'chip', idValue: '100001', status: 'prenada', gestationMonths: 3, cc: 3.6, note: '', createdAt: 1 },
    { id: '2', idType: 'chip', idValue: '100002', status: 'prenada', gestationMonths: 5, cc: 3.4, note: '', createdAt: 2 },
    { id: '3', idType: 'manual', idValue: '5500', status: 'vacia', structure: 'CL', ovary: 'OD', cc: 2.8, note: '', createdAt: 3 },
    { id: '4', idType: 'sn', idValue: '1', status: 'vacia', structure: 'Quiste', ovary: 'OI', cc: 2.2, note: '', createdAt: 4 },
  ];

  const stats = calculateSessionStatistics(animals, 'bovino');
  assert.equal(stats.total, 4);
  assert.equal(stats.pregnantCount, 2);
  assert.equal(stats.pregnantPct, 50);
  assert.equal(stats.emptyCount, 2);
  assert.equal(stats.emptyPct, 50);
  assert.equal(stats.avgGestationMonths, 4);
  assert.equal(Number(stats.avgCCAll.toFixed(1)), 3.0);
  assert.equal(Number(stats.avgCCPregnant.toFixed(1)), 3.5);
  assert.equal(Number(stats.avgCCEmpty.toFixed(1)), 2.5);
  assert.equal(stats.emptyByStructure.find((s) => s.structure === 'CL')?.count, 1);
  assert.equal(stats.emptyByStructure.find((s) => s.structure === 'Quiste')?.count, 1);
  assert.equal(stats.cyclingEmptyCount, 1);
  assert.equal(stats.cyclingEmptyPct, 50);
  assert.equal(stats.anestrusEmptyCount, 1);
  assert.equal(stats.lowCCCount, 2);
  assert.equal(stats.lowCCPct, 50);
  assert.equal(stats.lowCCAnimals[0].idValue, '5500');
  assert.equal(stats.lowCCAnimals[1].idValue, '1');
  assert.ok(stats.executiveSummaryText.includes('Se evaluaron un total de 4 animales'));

  // Frontera exacta CC <= 3.0 (3.0 entra, 3.2 no entra)
  const boundaryStats = calculateSessionStatistics(
    [
      { id: 'b1', idType: 'manual', idValue: '10', status: 'vacia', structure: 'CL', ovary: 'OD', cc: 3.0, note: '', createdAt: 1 },
      { id: 'b2', idType: 'manual', idValue: '11', status: 'prenada', gestationMonths: 4, cc: 3.2, note: '', createdAt: 2 },
    ],
    'bufalino'
  );
  assert.equal(boundaryStats.lowCCCount, 1);
  assert.equal(boundaryStats.lowCCAnimals[0].idValue, '10');
});

test('DD/MM/AAAA masking, display formatting, and strict calendar validation work accurately', () => {
  assert.equal(formatDateDisplay('2026-12-21'), '21/12/2026');
  assert.equal(formatDateMaskDMY('21122026'), '21/12/2026');
  assert.equal(formatDateMaskDMY('21-12'), '21/12');
  assert.equal(parseDMYToISO('21/12/2026'), '2026-12-21');
  assert.equal(parseDMYToISO('29/02/2024'), '2024-02-29'); // leap year valid
  assert.equal(parseDMYToISO('29/02/2025'), null); // non-leap year invalid
  assert.equal(parseDMYToISO('31/02/2026'), null);
  assert.equal(parseDMYToISO('15/13/2026'), null);
  assert.equal(parseDMYToISO('21/12/26'), null);
});

test('recalculateAnimalsForSession updates pregnant FPP on species/date change without touching empty animals', () => {
  const initial: AnimalRecord[] = [
    {
      id: 'p1',
      idType: 'chip',
      idValue: '100001',
      status: 'prenada',
      gestationMonths: 3,
      fpp: calculateFPP('2026-01-01', 'bovino', 3),
      cc: 3.4,
      note: 'Ok',
      createdAt: 1,
    },
    {
      id: 'v1',
      idType: 'manual',
      idValue: '22',
      status: 'vacia',
      structure: 'CL',
      ovary: 'OD',
      cc: 2.8,
      note: 'Ciclando',
      createdAt: 2,
    },
  ];

  // Change species to bufalino (+27 days: 283 -> 310)
  const bufalinoUpdated = recalculateAnimalsForSession(initial, '2026-01-01', 'bufalino');
  assert.equal(bufalinoUpdated[0].fpp, '2026-08-09');
  assert.equal(bufalinoUpdated[0].note, 'Ok');
  assert.equal(bufalinoUpdated[1].fpp, undefined);
  assert.equal(bufalinoUpdated[1].structure, 'CL');

  // Change date by +10 days
  const dateUpdated = recalculateAnimalsForSession(bufalinoUpdated, '2026-01-11', 'bufalino');
  assert.equal(dateUpdated[0].fpp, '2026-08-19');
});
