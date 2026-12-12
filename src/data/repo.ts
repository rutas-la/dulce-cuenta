import { isValidISODate } from '../domain/dates';
import { CURRENCIES } from '../domain/money';
import { Cents, Ingredient, IngredientKind, ISODate, Order, OrderItem, OrderStatus, Recipe, RecipeLine, UnitCode } from '../domain/types';
import { convert, isUnit } from '../domain/units';
import { SqlDb } from './db';

export type IdFn = () => string;
export type ClockFn = () => string;

export interface Settings {
  businessName: string;
  currency: string;
  countryCode: string; // phone prefix for WhatsApp, e.g. "54"
  /** Value of one hour of the baker's work. */
  hourlyRate: Cents;
  /** Gas or electricity of the oven per hour. */
  ovenRate: Cents;
  defaultMargin: number;
  defaultOverhead: number;
  /** Suggested prices are rounded up to this step (minor units). */
  roundTo: Cents;
  /** Deposit asked to confirm an order, in percent. */
  depositPct: number;
  /** Day the last backup file was shared (YYYY-MM-DD), '' if never. */
  lastBackupAt: string;
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  businessName: '',
  currency: 'USD',
  countryCode: '',
  hourlyRate: 0,
  ovenRate: 0,
  defaultMargin: 100,
  defaultOverhead: 10,
  roundTo: 0,
  depositPct: 50,
  lastBackupAt: '',
  onboarded: false,
};

export const LIMITS = {
  name: 80,
  phone: 30,
  notes: 500,
  unitName: 20,
  maxMoney: 1e13,
  maxQty: 1e7,
  maxPct: 1000,
  maxMinutes: 10000,
};

export class ValidationError extends Error {}

function cleanText(s: string | null | undefined, max: number): string | null {
  const t = (s ?? '').trim();
  if (!t) return null;
  return t.slice(0, max);
}

function req(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new ValidationError(msg);
}

const money = (v: unknown, allowZero = true) =>
  typeof v === 'number' && Number.isSafeInteger(v) && (allowZero ? v >= 0 : v > 0) && v <= LIMITS.maxMoney;
const qty = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= LIMITS.maxQty;
const pct = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= LIMITS.maxPct;
const minutes = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= LIMITS.maxMinutes;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface IngredientInput {
  name: string;
  kind?: IngredientKind;
  unit: UnitCode;
  pack_qty: number;
  pack_price: Cents;
  density?: number | null;
}

export interface RecipeInput {
  name: string;
  yield_qty: number;
  yield_unit: string;
  labor_min?: number;
  oven_min?: number;
  margin_pct?: number;
  overhead_pct?: number;
  sale_price?: Cents | null;
  notes?: string | null;
}

export interface OrderInput {
  customer: string;
  phone?: string | null;
  due_date: ISODate;
  due_time?: string | null;
  status?: OrderStatus;
  delivery_fee?: Cents;
  discount?: Cents;
  paid?: Cents;
  notes?: string | null;
}

export interface ItemInput {
  recipe_id?: string | null;
  description: string;
  qty: number;
  unit_price: Cents;
  unit_cost?: Cents;
}

const ING_COLS = 'id,name,kind,unit,pack_qty,pack_price,density,created_at,updated_at';
const REC_COLS = 'id,name,yield_qty,yield_unit,labor_min,oven_min,margin_pct,overhead_pct,sale_price,notes,created_at,updated_at';
const LINE_COLS = 'id,recipe_id,ingredient_id,qty,unit,position';
const ORD_COLS = 'id,customer,phone,due_date,due_time,status,delivery_fee,discount,paid,notes,created_at,updated_at';
const ITEM_COLS = 'id,order_id,recipe_id,description,qty,unit_price,unit_cost,position';

export class Repo {
  constructor(private db: SqlDb, private newId: IdFn, private now: ClockFn = () => new Date().toISOString()) {}

  // ---------- ingredients ----------
  listIngredients(): Promise<Ingredient[]> {
    return this.db.getAllAsync<Ingredient>(`SELECT ${ING_COLS} FROM ingredients ORDER BY kind, name COLLATE NOCASE`);
  }

  getIngredient(id: string): Promise<Ingredient | null> {
    return this.db.getFirstAsync<Ingredient>(`SELECT ${ING_COLS} FROM ingredients WHERE id=?`, [id]);
  }

  private checkIngredient(input: IngredientInput) {
    const name = cleanText(input.name, LIMITS.name);
    req(name, 'Escribe el nombre del ingrediente');
    req(isUnit(input.unit), 'Elige la unidad en que lo compras');
    req(qty(input.pack_qty), 'Escribe cuánto trae el paquete');
    req(money(input.pack_price), 'Escribe un precio válido');
    const density = input.density ?? null;
    req(density === null || (typeof density === 'number' && Number.isFinite(density) && density > 0 && density <= 50), 'El peso por taza no es válido');
    const kind: IngredientKind = input.kind === 'packaging' ? 'packaging' : 'ingredient';
    return { name, kind, unit: input.unit, pack_qty: input.pack_qty, pack_price: input.pack_price, density };
  }

  async createIngredient(input: IngredientInput): Promise<Ingredient> {
    const v = this.checkIngredient(input);
    const ts = this.now();
    const ing: Ingredient = { id: this.newId(), ...v, created_at: ts, updated_at: ts };
    await this.db.runAsync(`INSERT INTO ingredients (${ING_COLS}) VALUES (?,?,?,?,?,?,?,?,?)`, [
      ing.id, ing.name, ing.kind, ing.unit, ing.pack_qty, ing.pack_price, ing.density, ing.created_at, ing.updated_at,
    ]);
    return ing;
  }

  async updateIngredient(id: string, input: IngredientInput): Promise<void> {
    const v = this.checkIngredient(input);
    const r = await this.db.runAsync('UPDATE ingredients SET name=?,kind=?,unit=?,pack_qty=?,pack_price=?,density=?,updated_at=? WHERE id=?', [
      v.name, v.kind, v.unit, v.pack_qty, v.pack_price, v.density, this.now(), id,
    ]);
    req(r.changes === 1, 'El ingrediente ya no existe');
  }

  /** Recipes that use the ingredient (to warn before deleting it). */
  async ingredientUsage(id: string): Promise<{ id: string; name: string }[]> {
    return this.db.getAllAsync(
      'SELECT DISTINCT r.id, r.name FROM recipe_lines l JOIN recipes r ON r.id = l.recipe_id WHERE l.ingredient_id=? ORDER BY r.name COLLATE NOCASE',
      [id],
    );
  }

  /** Deletes the ingredient and removes it from every recipe that used it. */
  async deleteIngredient(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync('DELETE FROM recipe_lines WHERE ingredient_id=?', [id]);
      await tx.runAsync('DELETE FROM ingredients WHERE id=?', [id]);
    });
  }

  // ---------- recipes ----------
  listRecipes(): Promise<Recipe[]> {
    return this.db.getAllAsync<Recipe>(`SELECT ${REC_COLS} FROM recipes ORDER BY name COLLATE NOCASE`);
  }

  getRecipe(id: string): Promise<Recipe | null> {
    return this.db.getFirstAsync<Recipe>(`SELECT ${REC_COLS} FROM recipes WHERE id=?`, [id]);
  }

  async countRecipes(): Promise<number> {
    const r = await this.db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM recipes');
    return r?.n ?? 0;
  }

  private checkRecipe(input: RecipeInput, defaults: { margin: number; overhead: number }) {
    const name = cleanText(input.name, LIMITS.name);
    req(name, 'Escribe el nombre de la receta');
    req(qty(input.yield_qty), 'Escribe cuántas unidades rinde');
    const yieldUnit = cleanText(input.yield_unit, LIMITS.unitName) ?? 'unidades';
    const labor = input.labor_min ?? 0;
    const oven = input.oven_min ?? 0;
    req(minutes(labor), 'Los minutos de trabajo no son válidos');
    req(minutes(oven), 'Los minutos de horno no son válidos');
    const margin = input.margin_pct ?? defaults.margin;
    const overhead = input.overhead_pct ?? defaults.overhead;
    req(pct(margin), 'La ganancia debe ser entre 0 y 1000 %');
    req(pct(overhead), 'Los imprevistos deben ser entre 0 y 1000 %');
    const sale = input.sale_price ?? null;
    req(sale === null || money(sale), 'El precio de venta no es válido');
    return {
      name, yield_qty: input.yield_qty, yield_unit: yieldUnit, labor_min: labor, oven_min: oven, margin_pct: margin,
      overhead_pct: overhead, sale_price: sale, notes: cleanText(input.notes, LIMITS.notes),
    };
  }

  async createRecipe(input: RecipeInput, defaults = { margin: DEFAULT_SETTINGS.defaultMargin, overhead: DEFAULT_SETTINGS.defaultOverhead }): Promise<Recipe> {
    const v = this.checkRecipe(input, defaults);
    const ts = this.now();
    const r: Recipe = { id: this.newId(), ...v, created_at: ts, updated_at: ts };
    await this.db.runAsync(`INSERT INTO recipes (${REC_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [
      r.id, r.name, r.yield_qty, r.yield_unit, r.labor_min, r.oven_min, r.margin_pct, r.overhead_pct, r.sale_price, r.notes, r.created_at, r.updated_at,
    ]);
    return r;
  }

  async updateRecipe(id: string, input: RecipeInput): Promise<void> {
    const cur = await this.getRecipe(id);
    req(cur, 'La receta ya no existe');
    const v = this.checkRecipe(input, { margin: cur.margin_pct, overhead: cur.overhead_pct });
    await this.db.runAsync(
      'UPDATE recipes SET name=?,yield_qty=?,yield_unit=?,labor_min=?,oven_min=?,margin_pct=?,overhead_pct=?,sale_price=?,notes=?,updated_at=? WHERE id=?',
      [v.name, v.yield_qty, v.yield_unit, v.labor_min, v.oven_min, v.margin_pct, v.overhead_pct, v.sale_price, v.notes, this.now(), id],
    );
  }

  async setSalePrice(id: string, price: Cents | null): Promise<void> {
    req(price === null || money(price), 'El precio de venta no es válido');
    const r = await this.db.runAsync('UPDATE recipes SET sale_price=?, updated_at=? WHERE id=?', [price, this.now(), id]);
    req(r.changes === 1, 'La receta ya no existe');
  }

  /** Deletes the recipe and its lines. Orders keep their items (with the name and prices they had). */
  async deleteRecipe(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync('UPDATE order_items SET recipe_id=NULL WHERE recipe_id=?', [id]);
      await tx.runAsync('DELETE FROM recipe_lines WHERE recipe_id=?', [id]);
      await tx.runAsync('DELETE FROM recipes WHERE id=?', [id]);
    });
  }

  async duplicateRecipe(id: string): Promise<Recipe> {
    const src = await this.getRecipe(id);
    req(src, 'La receta ya no existe');
    const lines = await this.listLines(id);
    const ts = this.now();
    const copy: Recipe = { ...src, id: this.newId(), name: `${src.name} (copia)`.slice(0, LIMITS.name), created_at: ts, updated_at: ts };
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync(`INSERT INTO recipes (${REC_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [
        copy.id, copy.name, copy.yield_qty, copy.yield_unit, copy.labor_min, copy.oven_min, copy.margin_pct, copy.overhead_pct, copy.sale_price, copy.notes, copy.created_at, copy.updated_at,
      ]);
      for (const l of lines) {
        await tx.runAsync(`INSERT INTO recipe_lines (${LINE_COLS}) VALUES (?,?,?,?,?,?)`, [this.newId(), copy.id, l.ingredient_id, l.qty, l.unit, l.position]);
      }
    });
    return copy;
  }

  // ---------- recipe lines ----------
  listLines(recipeId?: string): Promise<RecipeLine[]> {
    return recipeId
      ? this.db.getAllAsync<RecipeLine>(`SELECT ${LINE_COLS} FROM recipe_lines WHERE recipe_id=? ORDER BY position, rowid`, [recipeId])
      : this.db.getAllAsync<RecipeLine>(`SELECT ${LINE_COLS} FROM recipe_lines ORDER BY recipe_id, position, rowid`);
  }

  private async checkLine(ingredientId: string, q: number, unit: UnitCode) {
    const ing = await this.getIngredient(ingredientId);
    req(ing, 'Elige un ingrediente');
    req(qty(q), 'Escribe una cantidad válida');
    req(isUnit(unit), 'Elige una unidad');
    req(
      convert(1, unit, ing.unit, ing.density) !== null,
      `No se puede pasar de ${unit} a ${ing.unit}. Para mezclar peso y volumen, indica cuánto pesa una taza de ${ing.name}.`,
    );
  }

  async addLine(recipeId: string, input: { ingredient_id: string; qty: number; unit: UnitCode }): Promise<RecipeLine> {
    const recipe = await this.getRecipe(recipeId);
    req(recipe, 'La receta ya no existe');
    await this.checkLine(input.ingredient_id, input.qty, input.unit);
    const pos = await this.db.getFirstAsync<{ p: number | null }>('SELECT MAX(position) AS p FROM recipe_lines WHERE recipe_id=?', [recipeId]);
    const line: RecipeLine = { id: this.newId(), recipe_id: recipeId, ingredient_id: input.ingredient_id, qty: input.qty, unit: input.unit, position: (pos?.p ?? -1) + 1 };
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync(`INSERT INTO recipe_lines (${LINE_COLS}) VALUES (?,?,?,?,?,?)`, [line.id, line.recipe_id, line.ingredient_id, line.qty, line.unit, line.position]);
      await tx.runAsync('UPDATE recipes SET updated_at=? WHERE id=?', [this.now(), recipeId]);
    });
    return line;
  }

  async updateLine(id: string, input: { ingredient_id: string; qty: number; unit: UnitCode }): Promise<void> {
    await this.checkLine(input.ingredient_id, input.qty, input.unit);
    const r = await this.db.runAsync('UPDATE recipe_lines SET ingredient_id=?, qty=?, unit=? WHERE id=?', [input.ingredient_id, input.qty, input.unit, id]);
    req(r.changes === 1, 'La línea ya no existe');
  }

  async deleteLine(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM recipe_lines WHERE id=?', [id]);
  }

  // ---------- orders ----------
  listOrders(): Promise<Order[]> {
    return this.db.getAllAsync<Order>(`SELECT ${ORD_COLS} FROM orders ORDER BY due_date, due_time`);
  }

  getOrder(id: string): Promise<Order | null> {
    return this.db.getFirstAsync<Order>(`SELECT ${ORD_COLS} FROM orders WHERE id=?`, [id]);
  }

  private checkOrder(input: OrderInput) {
    const customer = cleanText(input.customer, LIMITS.name);
    req(customer, 'Escribe el nombre del cliente');
    req(typeof input.due_date === 'string' && isValidISODate(input.due_date), 'Elige una fecha de entrega válida');
    const time = cleanText(input.due_time, 5);
    req(time === null || TIME.test(time), 'Escribe la hora como 15:30');
    const status = input.status ?? 'quote';
    req(['quote', 'confirmed', 'delivered', 'cancelled'].includes(status), 'Estado no válido');
    const fee = input.delivery_fee ?? 0;
    const discount = input.discount ?? 0;
    const paid = input.paid ?? 0;
    req(money(fee), 'El envío no es válido');
    req(money(discount), 'El descuento no es válido');
    req(money(paid), 'El monto cobrado no es válido');
    return {
      customer, phone: cleanText(input.phone, LIMITS.phone), due_date: input.due_date, due_time: time, status,
      delivery_fee: fee, discount, paid, notes: cleanText(input.notes, LIMITS.notes),
    };
  }

  async createOrder(input: OrderInput): Promise<Order> {
    const v = this.checkOrder(input);
    const ts = this.now();
    const o: Order = { id: this.newId(), ...v, created_at: ts, updated_at: ts };
    await this.db.runAsync(`INSERT INTO orders (${ORD_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [
      o.id, o.customer, o.phone, o.due_date, o.due_time, o.status, o.delivery_fee, o.discount, o.paid, o.notes, o.created_at, o.updated_at,
    ]);
    return o;
  }

  async updateOrder(id: string, input: OrderInput): Promise<void> {
    const cur = await this.getOrder(id);
    req(cur, 'El pedido ya no existe');
    const v = this.checkOrder({ ...input, status: input.status ?? cur.status, paid: input.paid ?? cur.paid });
    await this.db.runAsync(
      'UPDATE orders SET customer=?,phone=?,due_date=?,due_time=?,status=?,delivery_fee=?,discount=?,paid=?,notes=?,updated_at=? WHERE id=?',
      [v.customer, v.phone, v.due_date, v.due_time, v.status, v.delivery_fee, v.discount, v.paid, v.notes, this.now(), id],
    );
  }

  async setStatus(id: string, status: OrderStatus): Promise<void> {
    req(['quote', 'confirmed', 'delivered', 'cancelled'].includes(status), 'Estado no válido');
    const r = await this.db.runAsync('UPDATE orders SET status=?, updated_at=? WHERE id=?', [status, this.now(), id]);
    req(r.changes === 1, 'El pedido ya no existe');
  }

  /** Adds a payment (deposit or balance) to what the customer has paid. */
  async addPayment(id: string, amount: Cents): Promise<void> {
    req(money(amount, false), 'Escribe un monto válido');
    const r = await this.db.runAsync('UPDATE orders SET paid = paid + ?, updated_at=? WHERE id=? AND paid + ? <= ?', [amount, this.now(), id, amount, LIMITS.maxMoney]);
    req(r.changes === 1, 'El pedido ya no existe');
  }

  async setPaid(id: string, amount: Cents): Promise<void> {
    req(money(amount), 'Escribe un monto válido');
    const r = await this.db.runAsync('UPDATE orders SET paid=?, updated_at=? WHERE id=?', [amount, this.now(), id]);
    req(r.changes === 1, 'El pedido ya no existe');
  }

  async deleteOrder(id: string): Promise<void> {
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync('DELETE FROM order_items WHERE order_id=?', [id]);
      await tx.runAsync('DELETE FROM orders WHERE id=?', [id]);
    });
  }

  /**
   * "Repetir pedido": same customer and items, new date, as a quote with nothing paid.
   * `reprice` gives today's price and cost for items made from a recipe (prices go up), or null to keep the old ones.
   */
  async duplicateOrder(id: string, dueDate: ISODate, reprice?: (recipeId: string) => { unit_price: Cents; unit_cost: Cents } | null): Promise<Order> {
    const src = await this.getOrder(id);
    req(src, 'El pedido ya no existe');
    req(isValidISODate(dueDate), 'Elige una fecha de entrega válida');
    const items = await this.listItems(id);
    const ts = this.now();
    const o: Order = { ...src, id: this.newId(), due_date: dueDate, status: 'quote', paid: 0, created_at: ts, updated_at: ts };
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync(`INSERT INTO orders (${ORD_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [
        o.id, o.customer, o.phone, o.due_date, o.due_time, o.status, o.delivery_fee, o.discount, o.paid, o.notes, o.created_at, o.updated_at,
      ]);
      for (const it of items) {
        const now = it.recipe_id && reprice ? reprice(it.recipe_id) : null;
        await tx.runAsync(`INSERT INTO order_items (${ITEM_COLS}) VALUES (?,?,?,?,?,?,?,?)`, [
          this.newId(), o.id, it.recipe_id, it.description, it.qty, now?.unit_price ?? it.unit_price, now?.unit_cost ?? it.unit_cost, it.position,
        ]);
      }
    });
    return o;
  }

  // ---------- order items ----------
  listItems(orderId?: string): Promise<OrderItem[]> {
    return orderId
      ? this.db.getAllAsync<OrderItem>(`SELECT ${ITEM_COLS} FROM order_items WHERE order_id=? ORDER BY position, rowid`, [orderId])
      : this.db.getAllAsync<OrderItem>(`SELECT ${ITEM_COLS} FROM order_items ORDER BY order_id, position, rowid`);
  }

  private async checkItem(input: ItemInput) {
    const description = cleanText(input.description, LIMITS.name);
    req(description, 'Escribe qué lleva el pedido');
    req(qty(input.qty), 'Escribe una cantidad válida');
    req(money(input.unit_price), 'Escribe un precio válido');
    const cost = input.unit_cost ?? 0;
    req(money(cost), 'El costo no es válido');
    const recipeId = input.recipe_id ?? null;
    if (recipeId) req(await this.getRecipe(recipeId), 'La receta ya no existe');
    return { description, qty: input.qty, unit_price: input.unit_price, unit_cost: cost, recipe_id: recipeId };
  }

  async addItem(orderId: string, input: ItemInput): Promise<OrderItem> {
    req(await this.getOrder(orderId), 'El pedido ya no existe');
    const v = await this.checkItem(input);
    const pos = await this.db.getFirstAsync<{ p: number | null }>('SELECT MAX(position) AS p FROM order_items WHERE order_id=?', [orderId]);
    const it: OrderItem = { id: this.newId(), order_id: orderId, ...v, position: (pos?.p ?? -1) + 1 };
    await this.db.withTransactionAsync(async (tx) => {
      await tx.runAsync(`INSERT INTO order_items (${ITEM_COLS}) VALUES (?,?,?,?,?,?,?,?)`, [
        it.id, it.order_id, it.recipe_id, it.description, it.qty, it.unit_price, it.unit_cost, it.position,
      ]);
      await tx.runAsync('UPDATE orders SET updated_at=? WHERE id=?', [this.now(), orderId]);
    });
    return it;
  }

  async updateItem(id: string, input: ItemInput): Promise<void> {
    const v = await this.checkItem(input);
    const r = await this.db.runAsync('UPDATE order_items SET recipe_id=?,description=?,qty=?,unit_price=?,unit_cost=? WHERE id=?', [
      v.recipe_id, v.description, v.qty, v.unit_price, v.unit_cost, id,
    ]);
    req(r.changes === 1, 'El producto ya no existe');
  }

  async deleteItem(id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM order_items WHERE id=?', [id]);
  }

  // ---------- settings ----------
  async getSettings(): Promise<Settings> {
    const rows = await this.db.getAllAsync<{ key: string; value: string }>('SELECT key,value FROM settings');
    const out: Settings = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      if (!(r.key in out)) continue;
      try {
        const v = JSON.parse(r.value);
        if (typeof v === typeof (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[r.key]) (out as unknown as Record<string, unknown>)[r.key] = v;
      } catch {
        /* ignore corrupt value */
      }
    }
    return out;
  }

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const p = { ...patch };
    if (p.businessName !== undefined) p.businessName = p.businessName.trim().slice(0, 60);
    if (p.countryCode !== undefined) p.countryCode = p.countryCode.replace(/\D/g, '').slice(0, 4);
    if (p.currency !== undefined) req(CURRENCIES.some((c) => c.code === p.currency), 'Moneda no válida');
    for (const k of ['hourlyRate', 'ovenRate', 'roundTo'] as const) if (p[k] !== undefined) req(money(p[k]), 'Monto no válido');
    for (const k of ['defaultMargin', 'defaultOverhead'] as const) if (p[k] !== undefined) req(pct(p[k]), 'El porcentaje debe ser entre 0 y 1000');
    if (p.depositPct !== undefined) req(typeof p.depositPct === 'number' && p.depositPct >= 0 && p.depositPct <= 100, 'La seña debe ser entre 0 y 100 %');
    await this.db.withTransactionAsync(async (tx) => {
      for (const [k, v] of Object.entries(p)) {
        if (v === undefined || !(k in DEFAULT_SETTINGS)) continue;
        await tx.runAsync('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, JSON.stringify(v)]);
      }
    });
    return this.getSettings();
  }
}
