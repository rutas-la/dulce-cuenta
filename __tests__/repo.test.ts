import { migrate, SCHEMA_VERSION } from '../src/data/db';
import { DEFAULT_SETTINGS, Repo, ValidationError } from '../src/data/repo';
import { fixedClock, memoryDb, seqIds } from './helpers/sqlite';

async function setup() {
  const db = memoryDb();
  await migrate(db);
  return { db, repo: new Repo(db, seqIds(), fixedClock()) };
}

const flourInput = { name: ' Harina 0000 ', unit: 'kg' as const, pack_qty: 1, pack_price: 120000, density: 0.5 };

describe('schema', () => {
  it('migrates once and is idempotent', async () => {
    const { db } = await setup();
    await migrate(db);
    expect((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))!.user_version).toBe(SCHEMA_VERSION);
    const tables = (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).map((t) => t.name);
    expect(tables).toEqual(['ingredients', 'order_items', 'orders', 'recipe_lines', 'recipes', 'settings']);
  });
  it('database constraints reject bad rows even if code is bypassed', async () => {
    const { db } = await setup();
    await expect(db.runAsync("INSERT INTO ingredients VALUES ('x','n','ingredient','kg',0,1,NULL,'t','t')")).rejects.toThrow();
    await expect(db.runAsync("INSERT INTO ingredients VALUES ('x','n','otro','kg',1,1,NULL,'t','t')")).rejects.toThrow();
    await expect(db.runAsync("INSERT INTO recipe_lines VALUES ('l','nope','nope',1,'g',0)")).rejects.toThrow();
    await expect(db.runAsync("INSERT INTO orders (id,customer,due_date,status,created_at,updated_at) VALUES ('o','a','2026-01-01','raro','t','t')")).rejects.toThrow();
  });
});

describe('ingredients', () => {
  it('creates, trims, lists by kind and name, updates', async () => {
    const { repo } = await setup();
    const a = await repo.createIngredient(flourInput);
    expect(a.name).toBe('Harina 0000');
    await repo.createIngredient({ name: 'caja', unit: 'u', pack_qty: 1, pack_price: 1000, kind: 'packaging' });
    await repo.createIngredient({ name: 'azúcar', unit: 'kg', pack_qty: 1, pack_price: 150000 });
    expect((await repo.listIngredients()).map((i) => i.name)).toEqual(['azúcar', 'Harina 0000', 'caja']);
    await repo.updateIngredient(a.id, { ...flourInput, pack_price: 130000 });
    expect((await repo.getIngredient(a.id))!.pack_price).toBe(130000);
    await expect(repo.updateIngredient('nope-nope', flourInput)).rejects.toThrow('ya no existe');
  });
  it.each([
    [{ name: ' ' }, 'nombre'],
    [{ unit: 'kilo' }, 'unidad'],
    [{ pack_qty: 0 }, 'paquete'],
    [{ pack_qty: NaN }, 'paquete'],
    [{ pack_price: -1 }, 'precio'],
    [{ pack_price: 1.5 }, 'precio'],
    [{ density: 0 }, 'taza'],
    [{ density: 100 }, 'taza'],
  ])('validates %o', async (patch, msg) => {
    const { repo } = await setup();
    await expect(repo.createIngredient({ ...flourInput, ...(patch as object) })).rejects.toThrow(new RegExp(msg));
  });
  it('a zero price is allowed (gifts, things already at home)', async () => {
    const { repo } = await setup();
    await expect(repo.createIngredient({ ...flourInput, pack_price: 0 })).resolves.toBeTruthy();
  });
  it('deleting an ingredient removes it from recipes and reports usage first', async () => {
    const { repo } = await setup();
    const i = await repo.createIngredient(flourInput);
    const r = await repo.createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: 'tortas' });
    await repo.addLine(r.id, { ingredient_id: i.id, qty: 300, unit: 'g' });
    expect(await repo.ingredientUsage(i.id)).toEqual([{ id: r.id, name: 'Torta' }]);
    await repo.deleteIngredient(i.id);
    expect(await repo.listLines(r.id)).toEqual([]);
    expect(await repo.listIngredients()).toEqual([]);
  });
});

describe('recipes and lines', () => {
  it('creates with defaults, adds lines in order, refuses incompatible units', async () => {
    const { repo } = await setup();
    const flour = await repo.createIngredient(flourInput);
    const eggs = await repo.createIngredient({ name: 'Huevos', unit: 'u', pack_qty: 12, pack_price: 360000 });
    const r = await repo.createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: '' }, { margin: 80, overhead: 5 });
    expect(r).toMatchObject({ margin_pct: 80, overhead_pct: 5, yield_unit: 'unidades', sale_price: null, labor_min: 0 });
    await repo.addLine(r.id, { ingredient_id: flour.id, qty: 2, unit: 'taza' });
    await repo.addLine(r.id, { ingredient_id: eggs.id, qty: 4, unit: 'u' });
    expect((await repo.listLines(r.id)).map((l) => [l.unit, l.position])).toEqual([['taza', 0], ['u', 1]]);
    await expect(repo.addLine(r.id, { ingredient_id: eggs.id, qty: 100, unit: 'g' })).rejects.toThrow(/No se puede pasar de g a u/);
    await expect(repo.addLine(r.id, { ingredient_id: flour.id, qty: 0, unit: 'g' })).rejects.toThrow(/cantidad/);
    await expect(repo.addLine('nope-nope', { ingredient_id: flour.id, qty: 1, unit: 'g' })).rejects.toThrow(/receta/);
    await expect(repo.addLine(r.id, { ingredient_id: 'nope-nope', qty: 1, unit: 'g' })).rejects.toThrow(/ingrediente/);
    const [l1] = await repo.listLines(r.id);
    await repo.updateLine(l1.id, { ingredient_id: flour.id, qty: 250, unit: 'g' });
    expect((await repo.listLines(r.id))[0]).toMatchObject({ qty: 250, unit: 'g' });
    await repo.deleteLine(l1.id);
    expect(await repo.listLines(r.id)).toHaveLength(1);
  });
  it.each([
    [{ name: '' }, 'nombre'],
    [{ yield_qty: 0 }, 'rinde'],
    [{ labor_min: 1.5 }, 'trabajo'],
    [{ oven_min: -1 }, 'horno'],
    [{ margin_pct: 2000 }, 'ganancia'],
    [{ overhead_pct: -1 }, 'imprevistos'],
    [{ sale_price: -5 }, 'precio'],
  ])('validates %o', async (patch, msg) => {
    const { repo } = await setup();
    await expect(repo.createRecipe({ name: 'x', yield_qty: 1, yield_unit: 'u', ...(patch as object) })).rejects.toThrow(new RegExp(msg));
  });
  it('update keeps percentages when not given, sale price can be set and cleared', async () => {
    const { repo } = await setup();
    const r = await repo.createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: 'tortas', margin_pct: 150, overhead_pct: 12 });
    await repo.updateRecipe(r.id, { name: 'Torta grande', yield_qty: 2, yield_unit: 'tortas' });
    expect(await repo.getRecipe(r.id)).toMatchObject({ name: 'Torta grande', margin_pct: 150, overhead_pct: 12 });
    await repo.setSalePrice(r.id, 500000);
    expect((await repo.getRecipe(r.id))!.sale_price).toBe(500000);
    await repo.setSalePrice(r.id, null);
    expect((await repo.getRecipe(r.id))!.sale_price).toBeNull();
    await expect(repo.setSalePrice('nope-nope', 1)).rejects.toThrow();
    await expect(repo.updateRecipe('nope-nope', { name: 'x', yield_qty: 1, yield_unit: 'u' })).rejects.toThrow();
  });
  it('duplicates a recipe with its lines; deleting keeps order items', async () => {
    const { repo } = await setup();
    const flour = await repo.createIngredient(flourInput);
    const r = await repo.createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: 'tortas', sale_price: 1000 });
    await repo.addLine(r.id, { ingredient_id: flour.id, qty: 300, unit: 'g' });
    const copy = await repo.duplicateRecipe(r.id);
    expect(copy.name).toBe('Torta (copia)');
    expect(await repo.listLines(copy.id)).toHaveLength(1);
    expect(await repo.countRecipes()).toBe(2);
    const o = await repo.createOrder({ customer: 'Ana', due_date: '2026-12-24' });
    await repo.addItem(o.id, { recipe_id: r.id, description: 'Torta', qty: 1, unit_price: 1000, unit_cost: 400 });
    await repo.deleteRecipe(r.id);
    const [it] = await repo.listItems(o.id);
    expect(it).toMatchObject({ recipe_id: null, description: 'Torta', unit_price: 1000, unit_cost: 400 });
    expect(await repo.listLines(r.id)).toEqual([]);
  });
});

describe('orders', () => {
  it('creates, validates, updates without touching status and paid', async () => {
    const { repo } = await setup();
    const o = await repo.createOrder({ customer: ' Ana ', phone: ' 11 5555 ', due_date: '2026-12-24', due_time: '18:30', status: 'confirmed', paid: 1000 });
    expect(o).toMatchObject({ customer: 'Ana', phone: '11 5555', status: 'confirmed', paid: 1000, delivery_fee: 0, discount: 0 });
    await repo.updateOrder(o.id, { customer: 'Ana B', due_date: '2026-12-25', delivery_fee: 500 });
    expect(await repo.getOrder(o.id)).toMatchObject({ customer: 'Ana B', status: 'confirmed', paid: 1000, delivery_fee: 500, due_time: null });
    await expect(repo.updateOrder('nope-nope', { customer: 'x', due_date: '2026-12-25' })).rejects.toThrow();
  });
  it.each([
    [{ customer: '' }, 'cliente'],
    [{ due_date: '2026-02-30' }, 'fecha'],
    [{ due_time: '25:00' }, 'hora'],
    [{ due_time: '9:30' }, 'hora'],
    [{ status: 'raro' }, 'Estado'],
    [{ delivery_fee: -1 }, 'envío'],
    [{ discount: 0.5 }, 'descuento'],
    [{ paid: -1 }, 'cobrado'],
  ])('validates %o', async (patch, msg) => {
    const { repo } = await setup();
    await expect(repo.createOrder({ customer: 'x', due_date: '2026-12-24', ...(patch as object) })).rejects.toThrow(new RegExp(msg));
  });
  it('payments add up, can be corrected and stay non-negative', async () => {
    const { repo } = await setup();
    const o = await repo.createOrder({ customer: 'Ana', due_date: '2026-12-24' });
    await repo.addPayment(o.id, 500);
    await repo.addPayment(o.id, 250);
    expect((await repo.getOrder(o.id))!.paid).toBe(750);
    await expect(repo.addPayment(o.id, 0)).rejects.toThrow(ValidationError);
    await expect(repo.addPayment(o.id, -5)).rejects.toThrow(ValidationError);
    await expect(repo.addPayment('nope-nope', 5)).rejects.toThrow('ya no existe');
    await repo.setPaid(o.id, 0);
    expect((await repo.getOrder(o.id))!.paid).toBe(0);
    await repo.setStatus(o.id, 'delivered');
    expect((await repo.getOrder(o.id))!.status).toBe('delivered');
    await expect(repo.setStatus(o.id, 'x' as never)).rejects.toThrow();
  });
  it('concurrent payments never lose one', async () => {
    const { repo } = await setup();
    const o = await repo.createOrder({ customer: 'Ana', due_date: '2026-12-24' });
    await Promise.all(Array.from({ length: 20 }, () => repo.addPayment(o.id, 100)));
    expect((await repo.getOrder(o.id))!.paid).toBe(2000);
  });
  it('items: add in order, update, delete; delete order removes items; repeat order copies as a quote', async () => {
    const { repo } = await setup();
    const o = await repo.createOrder({ customer: 'Ana', due_date: '2026-12-24', status: 'delivered', paid: 999 });
    const a = await repo.addItem(o.id, { description: 'Torta', qty: 1, unit_price: 1000, unit_cost: 400 });
    await repo.addItem(o.id, { description: 'Velas', qty: 2, unit_price: 50 });
    expect((await repo.listItems(o.id)).map((i) => [i.description, i.position, i.unit_cost])).toEqual([['Torta', 0, 400], ['Velas', 1, 0]]);
    await repo.updateItem(a.id, { description: 'Torta grande', qty: 1, unit_price: 1500, unit_cost: 500 });
    expect((await repo.listItems(o.id))[0]).toMatchObject({ description: 'Torta grande', unit_price: 1500 });
    await expect(repo.addItem(o.id, { description: '', qty: 1, unit_price: 1 })).rejects.toThrow(/lleva/);
    await expect(repo.addItem(o.id, { description: 'x', qty: 0, unit_price: 1 })).rejects.toThrow(/cantidad/);
    await expect(repo.addItem(o.id, { description: 'x', qty: 1, unit_price: -1 })).rejects.toThrow(/precio/);
    await expect(repo.addItem(o.id, { description: 'x', qty: 1, unit_price: 1, recipe_id: 'nope-nope' })).rejects.toThrow(/receta/);
    await expect(repo.addItem('nope-nope', { description: 'x', qty: 1, unit_price: 1 })).rejects.toThrow(/pedido/);
    const copy = await repo.duplicateOrder(o.id, '2027-01-10');
    expect(copy).toMatchObject({ status: 'quote', paid: 0, due_date: '2027-01-10', customer: 'Ana' });
    expect(await repo.listItems(copy.id)).toHaveLength(2);
    await expect(repo.duplicateOrder(o.id, 'mañana')).rejects.toThrow();
    await repo.deleteOrder(o.id);
    expect(await repo.listItems(o.id)).toEqual([]);
    expect(await repo.listItems(copy.id)).toHaveLength(2);
    await repo.deleteItem((await repo.listItems(copy.id))[0].id);
    expect(await repo.listItems(copy.id)).toHaveLength(1);
  });
});

describe('settings', () => {
  it('defaults, saves, trims and validates', async () => {
    const { repo } = await setup();
    expect(await repo.getSettings()).toEqual(DEFAULT_SETTINGS);
    const s = await repo.saveSettings({ businessName: '  Dulces de Lu  ', countryCode: '+54 ', currency: 'ARS', hourlyRate: 500000, depositPct: 30, onboarded: true });
    expect(s).toMatchObject({ businessName: 'Dulces de Lu', countryCode: '54', currency: 'ARS', hourlyRate: 500000, depositPct: 30, onboarded: true });
    await expect(repo.saveSettings({ currency: 'BTC' })).rejects.toThrow();
    await expect(repo.saveSettings({ hourlyRate: -1 })).rejects.toThrow();
    await expect(repo.saveSettings({ depositPct: 101 })).rejects.toThrow();
    await expect(repo.saveSettings({ defaultMargin: 1001 })).rejects.toThrow();
  });
  it('ignores unknown keys and corrupt or mistyped values', async () => {
    const { db, repo } = await setup();
    await repo.saveSettings({ ...({ evil: 1 } as object) });
    await db.runAsync("INSERT INTO settings VALUES ('hourlyRate','{bad'),('depositPct','\"50\"')");
    const s = await repo.getSettings();
    expect(s.hourlyRate).toBe(0);
    expect(s.depositPct).toBe(50);
    expect('evil' in s).toBe(false);
  });
});
