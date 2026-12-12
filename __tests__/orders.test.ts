import {
  groupOf, groupOrders, itemTotal, monthOf, orderTotals, ordersInRange, shoppingList, suggestedDeposit, summarizeMonth,
} from '../src/domain/orders';
import { Ingredient, Order, OrderItem, Recipe, RecipeLine } from '../src/domain/types';

const ts = '2026-12-01T00:00:00.000Z';
const order = (p: Partial<Order> = {}): Order => ({
  id: 'o1', customer: 'Ana', phone: null, due_date: '2026-12-15', due_time: null, status: 'confirmed', delivery_fee: 0, discount: 0, paid: 0,
  notes: null, created_at: ts, updated_at: ts, ...p,
});
let k = 0;
const item = (p: Partial<OrderItem> = {}): OrderItem => ({
  id: `it-${++k}`, order_id: 'o1', recipe_id: null, description: 'Torta', qty: 1, unit_price: 1000, unit_cost: 400, position: k, ...p,
});

describe('orderTotals', () => {
  it('sums items, discount, delivery and payments', () => {
    const t = orderTotals(order({ delivery_fee: 300, discount: 200, paid: 1000 }), [item({ qty: 2 }), item({ qty: 1.5, unit_price: 333, unit_cost: 100 })]);
    expect(itemTotal({ qty: 1.5, unit_price: 333 })).toBe(500); // 499.5 rounds half up
    expect(t.items).toBe(2500);
    expect(t.total).toBe(2500 - 200 + 300);
    expect(t.cost).toBe(800 + 150);
    expect(t.profit).toBe(2500 - 200 - 950);
    expect(t.balance).toBe(2600 - 1000);
  });
  it('never discounts more than the items and reports overpayment as negative balance', () => {
    const t = orderTotals(order({ discount: 99999, delivery_fee: 100, paid: 500 }), [item()]);
    expect(t.total).toBe(100);
    expect(t.balance).toBe(-400);
    expect(t.profit).toBe(-400);
  });
  it('an empty order totals its delivery only', () => {
    expect(orderTotals(order({ delivery_fee: 250 }), [])).toMatchObject({ items: 0, total: 250, cost: 0, profit: 0 });
  });
});

describe('suggestedDeposit', () => {
  it.each([
    [10000, 50, 0, 5000],
    [10001, 50, 0, 5001],
    [10000, 30, 1000, 3000],
    [12345, 50, 1000, 7000],
    [1000, 50, 5000, 1000], // never above the total
    [10000, 0, 0, 0],
    [0, 50, 0, 0],
    [10000, 150, 0, 10000],
  ])('%d at %d%% step %d -> %d', (total, pct, step, out) => expect(suggestedDeposit(total, pct, step)).toBe(out));
});

describe('grouping', () => {
  const today = '2026-12-10';
  it.each([
    [{ status: 'confirmed', due_date: '2026-12-09' }, 'late'],
    [{ status: 'confirmed', due_date: '2026-12-10' }, 'today'],
    [{ status: 'confirmed', due_date: '2026-12-11' }, 'tomorrow'],
    [{ status: 'confirmed', due_date: '2026-12-17' }, 'week'],
    [{ status: 'confirmed', due_date: '2026-12-18' }, 'later'],
    [{ status: 'quote', due_date: '2026-12-01' }, 'quotes'],
    [{ status: 'delivered', due_date: '2026-12-20' }, 'done'],
    [{ status: 'cancelled', due_date: '2026-12-10' }, 'done'],
  ] as const)('%o -> %s', (o, g) => expect(groupOf(o, today)).toBe(g));

  it('orders groups and sorts by date and time (done: newest first)', () => {
    const os = [
      order({ id: 'a', due_date: '2026-12-10', due_time: '18:00' }),
      order({ id: 'b', due_date: '2026-12-10', due_time: '09:00' }),
      order({ id: 'c', due_date: '2026-12-10', due_time: null }),
      order({ id: 'd', due_date: '2026-12-05' }),
      order({ id: 'e', status: 'delivered', due_date: '2026-12-01' }),
      order({ id: 'f', status: 'delivered', due_date: '2026-12-03' }),
      order({ id: 'g', status: 'quote', due_date: '2026-12-30' }),
    ];
    const g = groupOrders(os, today);
    expect(g.map((x) => x.group)).toEqual(['late', 'today', 'quotes', 'done']);
    expect(g[1].orders.map((o) => o.id)).toEqual(['b', 'a', 'c']);
    expect(g[3].orders.map((o) => o.id)).toEqual(['f', 'e']);
  });
});

describe('shopping list', () => {
  const ing = (id: string, p: Partial<Ingredient>): Ingredient => ({
    id, name: id, kind: 'ingredient', unit: 'kg', pack_qty: 1, pack_price: 1000, density: null, created_at: ts, updated_at: ts, ...p,
  });
  const flour = ing('harina', { unit: 'kg', pack_qty: 1, pack_price: 120000 });
  const eggs = ing('huevos', { unit: 'u', pack_qty: 12, pack_price: 360000 });
  const box = ing('caja', { kind: 'packaging', unit: 'u', pack_qty: 1, pack_price: 1000 });
  const rec = (id: string, y: number): Recipe => ({
    id, name: id, yield_qty: y, yield_unit: 'u', labor_min: 0, oven_min: 0, margin_pct: 0, overhead_pct: 0, sale_price: null, notes: null, created_at: ts, updated_at: ts,
  });
  const torta = rec('torta', 1);
  const cup = rec('cupcakes', 12);
  const lines: RecipeLine[] = [
    { id: 'l1', recipe_id: 'torta', ingredient_id: 'harina', qty: 300, unit: 'g', position: 0 },
    { id: 'l2', recipe_id: 'torta', ingredient_id: 'huevos', qty: 4, unit: 'u', position: 1 },
    { id: 'l3', recipe_id: 'torta', ingredient_id: 'caja', qty: 1, unit: 'u', position: 2 },
    { id: 'l4', recipe_id: 'cupcakes', ingredient_id: 'harina', qty: 1, unit: 'kg', position: 0 },
    { id: 'l5', recipe_id: 'cupcakes', ingredient_id: 'huevos', qty: 1, unit: 'docena', position: 1 },
    { id: 'l6', recipe_id: 'cupcakes', ingredient_id: 'harina', qty: 1, unit: 'taza', position: 2 }, // no density: skipped
  ];
  const orders = [order({ id: 'o1' }), order({ id: 'o2' })];
  const items = [
    item({ order_id: 'o1', recipe_id: 'torta', qty: 2 }),
    item({ order_id: 'o2', recipe_id: 'cupcakes', qty: 18 }),
    item({ order_id: 'o2', recipe_id: null, description: 'Velitas' }),
    item({ order_id: 'o2', recipe_id: 'borrada', description: 'Receta vieja' }),
    item({ order_id: 'otro', recipe_id: 'torta', qty: 100 }),
  ];

  it('adds what every order needs, scaled by quantity over yield', () => {
    const l = shoppingList(orders, items, [torta, cup], lines, [flour, eggs, box]);
    const by = Object.fromEntries(l.rows.map((r) => [r.ingredient.id, r]));
    expect(by.harina.qty).toBeCloseTo(0.6 + 1.5, 9); // kg
    expect(by.harina.packs).toBe(3);
    expect(by.huevos.qty).toBe(8 + 18);
    expect(by.huevos.packs).toBe(3);
    expect(by.caja.qty).toBe(2);
    expect(l.rows.map((r) => r.ingredient.id)).toEqual(['harina', 'huevos', 'caja']); // ingredients first, packaging last
    expect(by.harina.buyCost).toBe(3 * 120000);
    expect(by.huevos.usedCost).toBe(26 * 30000);
    expect(l.usedCost).toBe(l.rows.reduce((a, r) => a + r.usedCost, 0));
    expect(l.skipped).toEqual(expect.arrayContaining(['Velitas', 'Receta vieja', 'cupcakes: harina']));
    expect(l.orders).toBe(2);
  });
  it('exact packs do not round up because of float noise', () => {
    const l = shoppingList([order()], [item({ recipe_id: 'torta', qty: 10 })], [torta], lines.slice(0, 1), [flour]);
    expect(l.rows[0].qty).toBe(3);
    expect(l.rows[0].packs).toBe(3);
  });
  it('ordersInRange: confirmed orders of the next N days counting today, late ones too; quotes only if asked', () => {
    const os = [
      order({ id: 'a', due_date: '2026-12-10' }),
      order({ id: 'b', due_date: '2026-12-17' }),
      order({ id: 'c', due_date: '2026-12-18' }),
      order({ id: 'd', due_date: '2026-12-09' }),
      order({ id: 'e', due_date: '2026-12-12', status: 'quote' }),
      order({ id: 'f', due_date: '2026-12-12', status: 'delivered' }),
    ];
    expect(ordersInRange(os, '2026-12-10', 7, false).map((o) => o.id)).toEqual(['a', 'd']); // 10..16 + late 09
    expect(ordersInRange(os, '2026-12-10', 8, false).map((o) => o.id)).toEqual(['a', 'b', 'd']);
    expect(ordersInRange(os, '2026-12-10', 7, true).map((o) => o.id)).toEqual(['a', 'd', 'e']);
    expect(ordersInRange([order({ status: 'quote', due_date: '2026-12-01' })], '2026-12-10', 7, true)).toEqual([]);
  });
});

describe('summarizeMonth', () => {
  it('counts only delivered orders of the month as sales and profit', () => {
    const os = [
      order({ id: 'a', status: 'delivered', due_date: '2026-12-02', paid: 2000, delivery_fee: 500, discount: 100 }),
      order({ id: 'b', status: 'delivered', due_date: '2026-12-20', paid: 0 }),
      order({ id: 'c', status: 'confirmed', due_date: '2026-12-25' }),
      order({ id: 'd', status: 'cancelled', due_date: '2026-12-05' }),
      order({ id: 'e', status: 'delivered', due_date: '2026-11-30' }),
      order({ id: 'f', status: 'quote', due_date: '2026-12-05' }),
    ];
    const its = [
      item({ order_id: 'a', recipe_id: 'torta', qty: 2 }),
      item({ order_id: 'b', recipe_id: 'torta', qty: 1 }),
      item({ order_id: 'b', recipe_id: null, description: ' Velas ', qty: 3, unit_price: 100, unit_cost: 0 }),
      item({ order_id: 'c', qty: 1 }),
      item({ order_id: 'd', qty: 5 }),
      item({ order_id: 'e', qty: 5 }),
    ];
    const s = summarizeMonth('2026-12', os, its);
    expect(s.delivered).toBe(2);
    expect(s.sales).toBe(2000 - 100 + 1000 + 300);
    expect(s.delivery).toBe(500);
    expect(s.cost).toBe(800 + 400);
    expect(s.profit).toBe(s.sales - s.cost);
    expect(s.toCollect).toBe(2400 - 2000 + 1300);
    expect(s.pending).toBe(1);
    expect(s.pendingTotal).toBe(1000);
    expect(s.top[0]).toEqual({ name: 'Torta', qty: 3, profit: 1800 });
    expect(s.top[1]).toEqual({ name: ' Velas ', qty: 3, profit: 300 });
    expect(monthOf('2026-12-31')).toBe('2026-12');
  });
});
