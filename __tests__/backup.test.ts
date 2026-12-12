import { BACKUP_APP, BackupError, exportBackup, parseBackup, restoreBackup } from '../src/data/backup';
import { migrate } from '../src/data/db';
import { Repo } from '../src/data/repo';
import { seedDemo } from '../src/services/demo';
import { fixedClock, memoryDb, seqIds } from './helpers/sqlite';

async function setup() {
  const db = memoryDb();
  await migrate(db);
  return { db, repo: new Repo(db, seqIds(), fixedClock()) };
}

async function seeded() {
  const s = await setup();
  await seedDemo(s.repo, '2026-12-10');
  return s;
}

describe('backup round trip', () => {
  it('exports everything and restores it identically on another phone', async () => {
    const a = await seeded();
    const settings = await a.repo.getSettings();
    const backup = await exportBackup(a.db, settings, new Date('2026-12-10T12:00:00Z'));
    expect(backup.app).toBe(BACKUP_APP);
    expect(backup.ingredients.length).toBeGreaterThan(10);
    expect('onboarded' in backup.settings).toBe(false);
    const text = JSON.stringify(backup);

    const b = await setup();
    await b.repo.createIngredient({ name: 'Algo viejo', unit: 'g', pack_qty: 1, pack_price: 1 });
    const parsed = parseBackup(text);
    const res = await restoreBackup(b.db, parsed);
    expect(res).toEqual({ recipes: 4, orders: 7 });
    for (const k of ['listIngredients', 'listRecipes', 'listLines', 'listOrders', 'listItems'] as const) {
      expect(await b.repo[k]()).toEqual(await a.repo[k]());
    }
    expect(await b.repo.getSettings()).toEqual({ ...settings, lastBackupAt: '', onboarded: true }); // the new phone has not saved a backup yet
  });

  it('restore is all or nothing', async () => {
    const a = await seeded();
    const backup = parseBackup(JSON.stringify(await exportBackup(a.db, await a.repo.getSettings())));
    const b = await setup();
    const keep = await b.repo.createIngredient({ name: 'Mío', unit: 'g', pack_qty: 1, pack_price: 1 });
    backup.order_items.push({ ...backup.order_items[0] }); // duplicate primary key: fails midway
    await expect(restoreBackup(b.db, backup)).rejects.toThrow();
    expect((await b.repo.listIngredients()).map((i) => i.id)).toEqual([keep.id]);
  });
});

describe('parseBackup rejects bad files', () => {
  let good: Record<string, unknown>;
  beforeAll(async () => {
    const a = await seeded();
    good = JSON.parse(JSON.stringify(await exportBackup(a.db, await a.repo.getSettings())));
  });
  const mutate = (fn: (d: any) => void) => {
    const d = JSON.parse(JSON.stringify(good));
    fn(d);
    return JSON.stringify(d);
  };

  it.each([
    ['not json', () => '{nope'],
    ['array', () => '[]'],
    ['another app', () => mutate((d) => (d.app = 'cuaderno-fiado'))],
    ['no version', () => mutate((d) => delete d.version)],
    ['missing table', () => mutate((d) => delete d.orders)],
    ['bad id', () => mutate((d) => (d.ingredients[0].id = "x'; DROP TABLE"))],
    ['bad unit', () => mutate((d) => (d.ingredients[0].unit = 'kilo'))],
    ['negative price', () => mutate((d) => (d.ingredients[0].pack_price = -1))],
    ['float price', () => mutate((d) => (d.ingredients[0].pack_price = 1.5))],
    ['zero pack', () => mutate((d) => (d.ingredients[0].pack_qty = 0))],
    ['huge name', () => mutate((d) => (d.recipes[0].name = 'x'.repeat(500)))],
    ['bad yield', () => mutate((d) => (d.recipes[0].yield_qty = 'many'))],
    ['bad minutes', () => mutate((d) => (d.recipes[0].labor_min = 1.5))],
    ['line to missing recipe', () => mutate((d) => (d.recipe_lines[0].recipe_id = 'aaaaaaaa-0000'))],
    ['line to missing ingredient', () => mutate((d) => (d.recipe_lines[0].ingredient_id = 'aaaaaaaa-0000'))],
    ['item to missing order', () => mutate((d) => (d.order_items[0].order_id = 'aaaaaaaa-0000'))],
    ['bad date', () => mutate((d) => (d.orders[0].due_date = '2026-13-01'))],
    ['bad time', () => mutate((d) => (d.orders[0].due_time = '8pm'))],
    ['bad status', () => mutate((d) => (d.orders[0].status = 'hacked'))],
    ['repeated ids', () => mutate((d) => d.ingredients.push(d.ingredients[0]))],
    ['bad timestamp', () => mutate((d) => (d.orders[0].created_at = 'ayer'))],
  ])('%s', (_name, make) => {
    expect(() => parseBackup(make())).toThrow(BackupError);
  });

  it('newer versions ask to update the app', () => {
    expect(() => parseBackup(JSON.stringify({ ...good, version: 99 }))).toThrow(/versión más nueva/);
  });

  it('items pointing to a deleted recipe are kept without the link; bad settings fall back to defaults', () => {
    const b = parseBackup(
      mutate((d) => {
        d.order_items[0].recipe_id = 'aaaaaaaa-0000';
        d.settings = { currency: 'BTC', hourlyRate: -5, depositPct: 500, businessName: 7, countryCode: 'abc' };
      }),
    );
    expect(b.order_items[0].recipe_id).toBeNull();
    expect(b.settings).toMatchObject({ currency: 'USD', hourlyRate: 0, depositPct: 50, businessName: '', countryCode: '' });
  });

  it('too big files are rejected before parsing', () => {
    expect(() => parseBackup(' '.repeat(31 * 1024 * 1024))).toThrow(/demasiado grande/);
  });
});
