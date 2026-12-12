import { addDays, daysBetween } from './dates';
import { linesByRecipe, lineCost, roundUpTo } from './costing';
import { Cents, Ingredient, ISODate, Order, OrderItem, OrderStatus, Recipe, RecipeLine, UnitCode } from './types';
import { convert } from './units';

export const STATUS_LABELS: Record<OrderStatus, string> = {
  quote: 'Presupuesto',
  confirmed: 'Confirmado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

export interface OrderTotals {
  /** Sum of the items. */
  items: Cents;
  /** What the customer pays: items − discount + delivery. Never negative. */
  total: Cents;
  cost: Cents;
  /** Items − discount − cost. Delivery is treated as passed through to the driver. */
  profit: Cents;
  paid: Cents;
  /** Still to collect. Negative means the customer paid more than the total. */
  balance: Cents;
}

export function itemTotal(i: Pick<OrderItem, 'qty' | 'unit_price'>): Cents {
  return Math.round(i.qty * i.unit_price);
}

export function orderTotals(order: Pick<Order, 'delivery_fee' | 'discount' | 'paid'>, items: Pick<OrderItem, 'qty' | 'unit_price' | 'unit_cost'>[]): OrderTotals {
  const sum = items.reduce((a, i) => a + itemTotal(i), 0);
  const cost = items.reduce((a, i) => a + Math.round(i.qty * i.unit_cost), 0);
  const discount = Math.min(Math.max(0, order.discount), sum);
  const total = sum - discount + Math.max(0, order.delivery_fee);
  return { items: sum, total, cost, profit: sum - discount - cost, paid: order.paid, balance: total - order.paid };
}

/** Deposit to ask for, rounded up to the price step and never above the total. */
export function suggestedDeposit(total: Cents, pct: number, roundTo: Cents): Cents {
  if (total <= 0 || pct <= 0) return 0;
  return Math.min(total, roundUpTo((total * Math.min(pct, 100)) / 100, roundTo));
}

export type OrderGroup = 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'quotes' | 'done';

export const GROUP_LABELS: Record<OrderGroup, string> = {
  late: 'Atrasados',
  today: 'Hoy',
  tomorrow: 'Mañana',
  week: 'Próximos 7 días',
  later: 'Más adelante',
  quotes: 'Presupuestos sin confirmar',
  done: 'Entregados y cancelados',
};

export function groupOf(o: Pick<Order, 'status' | 'due_date'>, today: ISODate): OrderGroup {
  if (o.status === 'delivered' || o.status === 'cancelled') return 'done';
  if (o.status === 'quote') return 'quotes';
  const d = daysBetween(today, o.due_date);
  if (d < 0) return 'late';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d <= 7) return 'week';
  return 'later';
}

export function groupOrders<T extends Pick<Order, 'status' | 'due_date' | 'due_time'>>(orders: T[], today: ISODate): { group: OrderGroup; orders: T[] }[] {
  const order: OrderGroup[] = ['late', 'today', 'tomorrow', 'week', 'later', 'quotes', 'done'];
  const map = new Map<OrderGroup, T[]>();
  for (const o of orders) {
    const g = groupOf(o, today);
    map.set(g, [...(map.get(g) ?? []), o]);
  }
  const key = (o: T) => `${o.due_date} ${o.due_time ?? '99:99'}`;
  return order
    .filter((g) => map.has(g))
    .map((g) => ({
      group: g,
      orders: map.get(g)!.sort((a, b) => (g === 'done' ? key(b).localeCompare(key(a)) : key(a).localeCompare(key(b)))),
    }));
}

// ---------- shopping list ----------

export interface ShoppingRow {
  ingredient: Ingredient;
  /** Amount needed, in the unit the ingredient is bought in. */
  qty: number;
  unit: UnitCode;
  /** Whole packages to buy. */
  packs: number;
  /** Cost of what is actually used. */
  usedCost: Cents;
  /** Cost of the whole packages. */
  buyCost: Cents;
}

export interface ShoppingList {
  rows: ShoppingRow[];
  orders: number;
  /** Items that could not be counted: free-text items, deleted recipes, unit problems. */
  skipped: string[];
  usedCost: Cents;
  buyCost: Cents;
}

/**
 * Orders to buy for: confirmed (and quotes if asked) due from today through the next `days` days,
 * today included, plus confirmed orders that are late and still have to be made.
 */
export function ordersInRange<T extends Pick<Order, 'status' | 'due_date'>>(orders: T[], from: ISODate, days: number, includeQuotes: boolean): T[] {
  const to = addDays(from, Math.max(1, days) - 1);
  return orders.filter((o) => {
    if (o.status === 'confirmed') return o.due_date <= to;
    return includeQuotes && o.status === 'quote' && o.due_date >= from && o.due_date <= to;
  });
}

export function shoppingList(
  orders: Order[],
  items: OrderItem[],
  recipes: Recipe[],
  lines: RecipeLine[],
  ingredients: Ingredient[],
): ShoppingList {
  const orderIds = new Set(orders.map((o) => o.id));
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const byRecipe = linesByRecipe(lines);
  const need = new Map<string, number>();
  const used = new Map<string, number>();
  const skipped: string[] = [];
  for (const it of items) {
    if (!orderIds.has(it.order_id)) continue;
    const r = it.recipe_id ? recipeMap.get(it.recipe_id) : undefined;
    if (!r) {
      skipped.push(it.description);
      continue;
    }
    const scale = it.qty / (r.yield_qty > 0 ? r.yield_qty : 1);
    for (const l of byRecipe.get(r.id) ?? []) {
      const ing = ingMap.get(l.ingredient_id);
      const c = lineCost(l, ing);
      const q = ing ? convert(l.qty, l.unit, ing.unit, ing.density) : null;
      if (!ing || c.problem || q === null) {
        skipped.push(`${r.name}: ${ing?.name ?? 'ingrediente borrado'}`);
        continue;
      }
      need.set(ing.id, (need.get(ing.id) ?? 0) + q * scale);
      used.set(ing.id, (used.get(ing.id) ?? 0) + c.cost * scale);
    }
  }
  const rows: ShoppingRow[] = [...need.entries()]
    .map(([id, qty]) => {
      const ing = ingMap.get(id)!;
      const q = Math.round(qty * 1e6) / 1e6;
      const packs = ing.pack_qty > 0 ? Math.ceil(q / ing.pack_qty - 1e-9) : 0;
      return { ingredient: ing, qty: q, unit: ing.unit, packs, usedCost: Math.round(used.get(id) ?? 0), buyCost: packs * ing.pack_price };
    })
    .sort((a, b) => (a.ingredient.kind === b.ingredient.kind ? a.ingredient.name.localeCompare(b.ingredient.name, 'es') : a.ingredient.kind === 'ingredient' ? -1 : 1));
  return {
    rows,
    orders: orders.length,
    skipped: [...new Set(skipped)],
    usedCost: rows.reduce((a, r) => a + r.usedCost, 0),
    buyCost: rows.reduce((a, r) => a + r.buyCost, 0),
  };
}

// ---------- monthly summary ----------

export interface MonthSummary {
  month: string; // YYYY-MM
  delivered: number;
  sales: Cents;
  delivery: Cents;
  cost: Cents;
  profit: Cents;
  /** Balance still owed on delivered orders of the month. */
  toCollect: Cents;
  /** Confirmed orders of the month not yet delivered. */
  pending: number;
  pendingTotal: Cents;
  top: { name: string; qty: number; profit: Cents }[];
}

export function monthOf(date: ISODate): string {
  return date.slice(0, 7);
}

export function summarizeMonth(month: string, orders: Order[], items: OrderItem[]): MonthSummary {
  const byOrder = new Map<string, OrderItem[]>();
  for (const it of items) byOrder.set(it.order_id, [...(byOrder.get(it.order_id) ?? []), it]);
  const s: MonthSummary = { month, delivered: 0, sales: 0, delivery: 0, cost: 0, profit: 0, toCollect: 0, pending: 0, pendingTotal: 0, top: [] };
  const top = new Map<string, { name: string; qty: number; profit: Cents }>();
  for (const o of orders) {
    if (monthOf(o.due_date) !== month) continue;
    const its = byOrder.get(o.id) ?? [];
    const t = orderTotals(o, its);
    if (o.status === 'delivered') {
      s.delivered++;
      s.sales += t.items - Math.min(Math.max(0, o.discount), t.items);
      s.delivery += Math.max(0, o.delivery_fee);
      s.cost += t.cost;
      s.profit += t.profit;
      s.toCollect += Math.max(0, t.balance);
      for (const it of its) {
        const key = it.recipe_id ?? `txt:${it.description.trim().toLowerCase()}`;
        const cur = top.get(key) ?? { name: it.description, qty: 0, profit: 0 };
        cur.qty += it.qty;
        cur.profit += itemTotal(it) - Math.round(it.qty * it.unit_cost);
        top.set(key, cur);
      }
    } else if (o.status === 'confirmed') {
      s.pending++;
      s.pendingTotal += t.total;
    }
  }
  s.top = [...top.values()].sort((a, b) => b.profit - a.profit).slice(0, 5);
  return s;
}
