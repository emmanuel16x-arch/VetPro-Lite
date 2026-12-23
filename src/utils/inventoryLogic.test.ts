import test from 'node:test';
import assert from 'node:assert/strict';
import type { InventoryRecord } from '../types/inventory';
import {
  STAGE_LABELS,
  calculateInventoryStatistics,
  findDuplicateInventoryAnimal,
  getNextInventorySnNumber,
  getStageLabel,
  getStageOptions,
  inferSexAndStageFromLegacyCategory,
  refreshInventoryLabelsForSpecies,
  sortInventoryForReport,
  sortInventoryRecords,
} from './inventoryLogic';
import {
  INVENTORY_STORAGE_KEY,
  clearInventoryState,
  createInitialInventoryState,
  loadInventoryState,
  saveInventoryState,
} from './inventoryStorage';
import { STORAGE_KEY } from './storage';

test('STAGE_LABELS enforces 1:1 mirror mapping across species, sex, and stageIndex 0..3', () => {
  assert.deepEqual(STAGE_LABELS.bovino.hembra, ['Becerra', 'Mauta', 'Novilla', 'Vaca']);
  assert.deepEqual(STAGE_LABELS.bovino.macho, ['Becerro', 'Maute', 'Novillo', 'Toro']);
  assert.deepEqual(STAGE_LABELS.bufalino.hembra, ['Bucerra', 'Mauta', 'Bubilla', 'Búfala']);
  assert.deepEqual(STAGE_LABELS.bufalino.macho, ['Bucerro', 'Maute', 'Bubillo', 'Búfalo']);

  // Mirror checks preserving stageIndex
  assert.equal(getStageLabel('bovino', 'hembra', 3), 'Vaca');
  assert.equal(getStageLabel('bovino', 'macho', 3), 'Toro');
  assert.equal(getStageLabel('bufalino', 'hembra', 2), 'Bubilla');
  assert.equal(getStageLabel('bufalino', 'macho', 2), 'Bubillo');
  assert.equal(getStageLabel('bovino', 'hembra', 1), 'Mauta');
  assert.equal(getStageLabel('bovino', 'macho', 1), 'Maute');
  assert.equal(getStageLabel('bufalino', 'hembra', 0), 'Bucerra');
  assert.equal(getStageLabel('bufalino', 'macho', 0), 'Bucerro');

  const opts = getStageOptions('bufalino', 'macho');
  assert.deepEqual(
    opts.map((o) => `${o.stageIndex}:${o.label}`),
    ['0:Bucerro', '1:Maute', '2:Bubillo', '3:Búfalo']
  );
});

test('inferSexAndStageFromLegacyCategory migrates old V2 categories safely', () => {
  assert.deepEqual(inferSexAndStageFromLegacyCategory('bovino', 'torete'), {
    sex: 'macho',
    stageIndex: 2,
  });
  assert.deepEqual(inferSexAndStageFromLegacyCategory('bufalino', 'Búfala Joven'), {
    sex: 'hembra',
    stageIndex: 2,
  });
  assert.deepEqual(inferSexAndStageFromLegacyCategory('bovino', 'mauta_maute', 'macho'), {
    sex: 'macho',
    stageIndex: 1,
  });
  assert.deepEqual(inferSexAndStageFromLegacyCategory('bufalino', 'becerro', 'hembra'), {
    sex: 'hembra',
    stageIndex: 0,
  });
});

test('getNextInventorySnNumber increments independently from 1', () => {
  assert.equal(getNextInventorySnNumber([]), 1);

  const animals: InventoryRecord[] = [
    {
      id: 'a1',
      idType: 'chip',
      idValue: '123456',
      sex: 'hembra',
      stageIndex: 3,
      categoryLabel: 'Vaca',
      note: '',
      createdAt: 1,
    },
    {
      id: 'a2',
      idType: 'sn',
      idValue: '2',
      sex: 'hembra',
      stageIndex: 2,
      categoryLabel: 'Novilla',
      note: '',
      createdAt: 2,
    },
  ];
  assert.equal(getNextInventorySnNumber(animals), 3);
});

test('findDuplicateInventoryAnimal detects same idType and idValue unless ignored', () => {
  const animals: InventoryRecord[] = [
    {
      id: 'rec-1',
      idType: 'chip',
      idValue: '889900',
      sex: 'hembra',
      stageIndex: 3,
      categoryLabel: 'Vaca',
      note: '',
      createdAt: 1,
    },
    {
      id: 'rec-2',
      idType: 'manual',
      idValue: '889900',
      sex: 'macho',
      stageIndex: 3,
      categoryLabel: 'Toro',
      note: '',
      createdAt: 2,
    },
  ];

  assert.equal(findDuplicateInventoryAnimal(animals, 'chip', '889900')?.id, 'rec-1');
  assert.equal(findDuplicateInventoryAnimal(animals, 'chip', '889900', 'rec-1'), undefined);
  assert.equal(findDuplicateInventoryAnimal(animals, 'manual', '889900')?.id, 'rec-2');
  assert.equal(findDuplicateInventoryAnimal(animals, 'chip', '111222'), undefined);
});

test('sortInventoryForReport sorts numeric IDs ascending and places S/N at end', () => {
  const animals: InventoryRecord[] = [
    { id: '1', idType: 'sn', idValue: '2', sex: 'macho', stageIndex: 0, categoryLabel: 'Becerro', note: '', createdAt: 1 },
    { id: '2', idType: 'chip', idValue: '000500', sex: 'hembra', stageIndex: 3, categoryLabel: 'Vaca', note: '', createdAt: 2 },
    { id: '3', idType: 'manual', idValue: '42', sex: 'macho', stageIndex: 3, categoryLabel: 'Toro', note: '', createdAt: 3 },
    { id: '4', idType: 'sn', idValue: '1', sex: 'hembra', stageIndex: 0, categoryLabel: 'Becerra', note: '', createdAt: 4 },
  ];

  const sorted = sortInventoryForReport(animals);
  assert.deepEqual(
    sorted.map((a) => `${a.idType}:${a.idValue}`),
    ['manual:42', 'chip:000500', 'sn:1', 'sn:2']
  );

  const byChipAsc = sortInventoryRecords(animals, 'chip_asc');
  assert.deepEqual(
    byChipAsc.map((a) => a.id),
    ['3', '2', '4', '1']
  );

  const byPass = sortInventoryRecords(animals, 'pass');
  assert.deepEqual(
    byPass.map((a) => a.id),
    ['1', '2', '3', '4']
  );
});

test('calculateInventoryStatistics derives totals and 8 non-redundant category rows', () => {
  const animals: InventoryRecord[] = [
    { id: '1', idType: 'chip', idValue: '100001', sex: 'hembra', stageIndex: 3, categoryLabel: 'Vaca', note: '', createdAt: 1 },
    { id: '2', idType: 'chip', idValue: '100002', sex: 'hembra', stageIndex: 3, categoryLabel: 'Vaca', note: '', createdAt: 2 },
    { id: '3', idType: 'manual', idValue: '15', sex: 'hembra', stageIndex: 0, categoryLabel: 'Becerra', note: '', createdAt: 3 },
    { id: '4', idType: 'sn', idValue: '1', sex: 'macho', stageIndex: 3, categoryLabel: 'Toro', note: '', createdAt: 4 },
  ];

  const stats = calculateInventoryStatistics(animals, 'bovino');
  assert.equal(stats.total, 4);
  assert.equal(stats.femaleCount, 3);
  assert.equal(stats.femalePct, 75);
  assert.equal(stats.maleCount, 1);
  assert.equal(stats.malePct, 25);
  assert.equal(stats.femaleCount + stats.maleCount, stats.total);
  assert.equal(stats.byCategory.length, 8);

  const vacaRow = stats.byCategory.find((c) => c.sex === 'hembra' && c.stageIndex === 3);
  assert.equal(vacaRow?.label, 'Vaca');
  assert.equal(vacaRow?.count, 2);
  assert.equal(vacaRow?.pct, 50);

  const becerraRow = stats.byCategory.find((c) => c.sex === 'hembra' && c.stageIndex === 0);
  assert.equal(becerraRow?.label, 'Becerra');
  assert.equal(becerraRow?.count, 1);

  assert.ok(
    stats.byCategory.every((c) => !c.label.includes('(Hembra)') && !c.label.includes('(Macho)'))
  );

  const bufStats = calculateInventoryStatistics(
    [
      { id: 'b1', idType: 'chip', idValue: '200001', sex: 'hembra', stageIndex: 2, categoryLabel: 'Bubilla', note: '', createdAt: 1 },
      { id: 'b2', idType: 'chip', idValue: '200002', sex: 'macho', stageIndex: 2, categoryLabel: 'Bubillo', note: '', createdAt: 2 },
    ],
    'bufalino'
  );
  assert.equal(bufStats.byCategory.find((c) => c.sex === 'hembra' && c.stageIndex === 2)?.label, 'Bubilla');
  assert.equal(bufStats.byCategory.find((c) => c.sex === 'macho' && c.stageIndex === 2)?.label, 'Bubillo');
});

test('inventory storage migrates legacy records and stays completely isolated from V1', () => {
  assert.notEqual(INVENTORY_STORAGE_KEY, STORAGE_KEY);
  assert.equal(INVENTORY_STORAGE_KEY, 'vetpro_lite_inventory_session_v2');
  assert.equal(STORAGE_KEY, 'vetpro_lite_active_session_v1');

  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };

  store.set(STORAGE_KEY, JSON.stringify({ session: { farmName: 'Palpacion Intacta' }, animals: [{ id: 'p1' }] }));

  const init = createInitialInventoryState();
  assert.equal(init.animals.length, 0);
  assert.equal(init.settings.burstMode, false);
  assert.equal(init.settings.lockedSex, null);
  assert.equal(init.settings.lockedStageIndex, null);

  saveInventoryState({
    animals: [
      {
        id: 'inv-1',
        idType: 'chip',
        idValue: '555666',
        sex: 'hembra',
        stageIndex: 3,
        categoryLabel: 'Vaca',
        note: '',
        createdAt: 10,
      },
    ],
    settings: {
      soundEnabled: true,
      burstMode: true,
      lockedSex: 'hembra',
      lockedStageIndex: 3,
    },
  });

  const loaded = loadInventoryState('bovino');
  assert.equal(loaded.animals.length, 1);
  assert.equal(loaded.animals[0].sex, 'hembra');
  assert.equal(loaded.animals[0].stageIndex, 3);
  assert.equal(loaded.settings.burstMode, true);
  assert.equal(loaded.settings.lockedSex, 'hembra');
  assert.equal(loaded.settings.lockedStageIndex, 3);

  const cleared = clearInventoryState();
  assert.equal(cleared.animals.length, 0);
  assert.equal(store.get(INVENTORY_STORAGE_KEY), undefined);
  assert.ok(store.get(STORAGE_KEY)?.includes('Palpacion Intacta'));

  // Migración de esquema previo (category -> sex + stageIndex)
  store.set(
    INVENTORY_STORAGE_KEY,
    JSON.stringify({
      animals: [
        { id: 'leg-1', idType: 'manual', idValue: '10', category: 'torete', sex: 'macho', note: '', createdAt: 1 },
        { id: 'leg-2', idType: 'manual', idValue: '11', category: 'Búfala Joven', sex: 'hembra', note: '', createdAt: 2 },
      ],
      settings: {
        soundEnabled: true,
        burstMode: true,
        lockedCategory: 'torete',
        lockedSex: 'macho',
      },
    })
  );
  const migrated = loadInventoryState('bufalino');
  assert.equal(migrated.animals[0].sex, 'macho');
  assert.equal(migrated.animals[0].stageIndex, 2);
  assert.equal(migrated.animals[0].categoryLabel, 'Bubillo');
  assert.equal(migrated.animals[1].sex, 'hembra');
  assert.equal(migrated.animals[1].stageIndex, 2);
  assert.equal(migrated.animals[1].categoryLabel, 'Bubilla');
  assert.equal(migrated.settings.lockedSex, 'macho');
  assert.equal(migrated.settings.lockedStageIndex, 2);
});

test('refreshInventoryLabelsForSpecies updates stored categoryLabel while preserving sex and stageIndex', () => {
  const bovinos: InventoryRecord[] = [
    { id: '1', idType: 'chip', idValue: '1001', sex: 'hembra', stageIndex: 3, categoryLabel: 'Vaca', note: 'OK', createdAt: 1 },
    { id: '2', idType: 'chip', idValue: '1002', sex: 'hembra', stageIndex: 2, categoryLabel: 'Novilla', note: '', createdAt: 2 },
    { id: '3', idType: 'manual', idValue: '5', sex: 'macho', stageIndex: 2, categoryLabel: 'Novillo', note: '', createdAt: 3 },
    { id: '4', idType: 'sn', idValue: '1', sex: 'macho', stageIndex: 0, categoryLabel: 'Becerro', note: '', createdAt: 4 },
  ];

  const bufalinos = refreshInventoryLabelsForSpecies(bovinos, 'bufalino');
  assert.deepEqual(
    bufalinos.map((a) => `${a.sex}:${a.stageIndex}:${a.categoryLabel}`),
    [
      'hembra:3:Búfala',
      'hembra:2:Bubilla',
      'macho:2:Bubillo',
      'macho:0:Bucerro',
    ]
  );
  assert.equal(bufalinos[0].note, 'OK');

  const backToBovinos = refreshInventoryLabelsForSpecies(bufalinos, 'bovino');
  assert.deepEqual(
    backToBovinos.map((a) => a.categoryLabel),
    ['Vaca', 'Novilla', 'Novillo', 'Becerro']
  );
});
