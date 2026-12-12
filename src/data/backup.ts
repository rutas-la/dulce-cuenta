import { isValidISODate } from '../domain/dates';
import { CURRENCIES } from '../domain/money';
import { isUnit } from '../domain/units';
import { SqlDb } from './db';
import { DEFAULT_SETTINGS, LIMITS, Settings } from './repo';

export const BACKUP_APP = 'dulce-cuenta';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 30 * 1024 * 1024;

const COLS = {
  ingredients: ['id', 'name', 'kind', 'unit', 'pack_qty', 'pack_price', 'density', 'created_at', 'updated_at'],
  recipes: ['id', 'name', 'yield_qty', 'yield_unit', 'labor_min', 'oven_min', 'margin_pct', 'overhead_pct', 'sale_price', 'notes', 'created_at', 'updated_at'],
  recipe_lines: ['id', 'recipe_id', 'ingredient_id', 'qty', 'unit', 'position'],
  orders: ['id', 'customer', 'phone', 'due_date', 'due_time', 'status', 'delivery_fee', 'discount', 'paid', 'notes', 'created_at', 'updated_at'],
  order_items: ['id', 'order_id', 'recipe_id', 'description', 'qty', 'unit_price', 'unit_cost', 'position'],
} as const;
type Table = keyof typeof COLS;
const TABLES: Table[] = ['ingredients', 'recipes', 'recipe_lines', 'orders', 'order_items'];
type Row = Record<string, string | number | null>;

type BackupSettings = Omit<Settings, 'onboarded' | 'lastBackupAt'>;

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exported_at: string;
  settings: BackupSettings;
  ingredients: Row[];
  recipes: Row[];
  recipe_lines: Row[];
  orders: Row[];
  order_items: Row[];
}

export class BackupError extends Error {}

export async function exportBackup(db: SqlDb, settings: Settings, now = new Date()): Promise<Backup> {
  const read = (t: Table) => db.getAllAsync<Row>(`SELECT ${COLS[t].join(',')} FROM ${t} ORDER BY rowid`);
  const [ingredients, recipes, recipe_lines, orders, order_items] = await Promise.all(TABLES.map(read));
  const { onboarded: _o, lastBackupAt: _b, ...rest } = settings;
  void _o;
  void _b;
  return { app: BACKUP_APP, version: BACKUP_VERSION, exported_at: now.toISOString(), settings: rest, ingredients, recipes, recipe_lines, orders, order_items };
}

// ---------- strict validation: a backup file is untrusted input ----------
const ID = /^[0-9A-Za-z-]{8,64}$/;
const isId = (v: unknown) => typeof v === 'string' && ID.test(v);
const TS = (v: unknown) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const str = (v: unknown, max: number, nullable = true) =>
  (nullable && (v === null || v === undefined)) || (typeof v === 'string' && v.length <= max && (nullable || v.trim().length > 0));
const int = (v: unknown, min = 0) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= LIMITS.maxMoney;
const num = (v: unknown, min: number, max: number, exclusiveMin = false) =>
  typeof v === 'number' && Number.isFinite(v) && (exclusiveMin ? v > min : v >= min) && v <= max;

function check(cond: boolean, what: string): asserts cond {
  if (!cond) throw new BackupError(`El archivo no es un respaldo válido (${what}).`);
}

function validRow(t: Table, r: unknown, i: number): Row {
  check(!!r && typeof r === 'object' && !Array.isArray(r), `${t} ${i + 1}`);
  const o = r as Record<string, unknown>;
  const where = `${t} ${i + 1}`;
  check(isId(o.id), `${where}: id`);
  switch (t) {
    case 'ingredients':
      check(str(o.name, LIMITS.name, false), `${where}: nombre`);
      check(o.kind === 'ingredient' || o.kind === 'packaging', `${where}: tipo`);
      check(isUnit(o.unit), `${where}: unidad`);
      check(num(o.pack_qty, 0, LIMITS.maxQty, true), `${where}: cantidad`);
      check(int(o.pack_price), `${where}: precio`);
      check(o.density === null || o.density === undefined || num(o.density, 0, 50, true), `${where}: peso por taza`);
      break;
    case 'recipes':
      check(str(o.name, LIMITS.name, false), `${where}: nombre`);
      check(num(o.yield_qty, 0, LIMITS.maxQty, true), `${where}: rinde`);
      check(str(o.yield_unit, LIMITS.unitName, false), `${where}: unidad`);
      check(Number.isInteger(o.labor_min) && num(o.labor_min, 0, LIMITS.maxMinutes), `${where}: minutos de trabajo`);
      check(Number.isInteger(o.oven_min) && num(o.oven_min, 0, LIMITS.maxMinutes), `${where}: minutos de horno`);
      check(num(o.margin_pct, 0, LIMITS.maxPct) && num(o.overhead_pct, 0, LIMITS.maxPct), `${where}: porcentajes`);
      check(o.sale_price === null || o.sale_price === undefined || int(o.sale_price), `${where}: precio`);
      check(str(o.notes, LIMITS.notes), `${where}: notas`);
      break;
    case 'recipe_lines':
      check(isId(o.recipe_id) && isId(o.ingredient_id), `${where}: receta o ingrediente`);
      check(num(o.qty, 0, LIMITS.maxQty, true), `${where}: cantidad`);
      check(isUnit(o.unit), `${where}: unidad`);
      check(Number.isSafeInteger(o.position), `${where}: orden`);
      break;
    case 'orders':
      check(str(o.customer, LIMITS.name, false), `${where}: cliente`);
      check(str(o.phone, LIMITS.phone) && str(o.notes, LIMITS.notes), `${where}: teléfono o notas`);
      check(typeof o.due_date === 'string' && isValidISODate(o.due_date), `${where}: fecha`);
      check(o.due_time === null || o.due_time === undefined || (typeof o.due_time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.due_time)), `${where}: hora`);
      check(['quote', 'confirmed', 'delivered', 'cancelled'].includes(o.status as string), `${where}: estado`);
      check(int(o.delivery_fee) && int(o.discount) && int(o.paid), `${where}: montos`);
      break;
    case 'order_items':
      check(isId(o.order_id), `${where}: pedido`);
      check(o.recipe_id === null || o.recipe_id === undefined || isId(o.recipe_id), `${where}: receta`);
      check(str(o.description, LIMITS.name, false), `${where}: descripción`);
      check(num(o.qty, 0, LIMITS.maxQty, true), `${where}: cantidad`);
      check(int(o.unit_price) && int(o.unit_cost), `${where}: precio o costo`);
      check(Number.isSafeInteger(o.position), `${where}: orden`);
      break;
  }
  if (t === 'ingredients' || t === 'recipes' || t === 'orders') check(TS(o.created_at) && TS(o.updated_at), `${where}: fechas internas`);
  const row: Row = {};
  for (const c of COLS[t]) row[c] = (o[c] as string | number | null | undefined) ?? null;
  return row;
}

function settingsFrom(raw: unknown): BackupSettings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const pick = <T,>(v: unknown, ok: (v: unknown) => boolean, def: T): T => (ok(v) ? (v as T) : def);
  return {
    businessName: typeof s.businessName === 'string' ? s.businessName.slice(0, 60) : d.businessName,
    currency: pick(s.currency, (v) => CURRENCIES.some((c) => c.code === v), d.currency),
    countryCode: pick(s.countryCode, (v) => typeof v === 'string' && /^\d{0,4}$/.test(v), ''),
    hourlyRate: pick(s.hourlyRate, (v) => int(v), d.hourlyRate),
    ovenRate: pick(s.ovenRate, (v) => int(v), d.ovenRate),
    roundTo: pick(s.roundTo, (v) => int(v), d.roundTo),
    defaultMargin: pick(s.defaultMargin, (v) => num(v, 0, LIMITS.maxPct), d.defaultMargin),
    defaultOverhead: pick(s.defaultOverhead, (v) => num(v, 0, LIMITS.maxPct), d.defaultOverhead),
    depositPct: pick(s.depositPct, (v) => num(v, 0, 100), d.depositPct),
  };
}

export function parseBackup(text: string): Backup {
  check(text.length <= MAX_BACKUP_BYTES, 'demasiado grande');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('El archivo no es un respaldo válido (no se puede leer).');
  }
  check(!!data && typeof data === 'object' && !Array.isArray(data), 'formato');
  const d = data as Record<string, unknown>;
  check(d.app === BACKUP_APP, 'no es de Dulce Cuenta');
  check(typeof d.version === 'number' && d.version >= 1, 'versión');
  if ((d.version as number) > BACKUP_VERSION) throw new BackupError('Este respaldo es de una versión más nueva de la app. Actualiza la app e inténtalo de nuevo.');
  for (const t of TABLES) check(Array.isArray(d[t]), t);
  const out = {} as Record<Table, Row[]>;
  for (const t of TABLES) out[t] = (d[t] as unknown[]).map((r, i) => validRow(t, r, i));
  // unique ids and referential integrity
  const ids = (t: Table) => new Set(out[t].map((r) => r.id as string));
  for (const t of TABLES) check(ids(t).size === out[t].length, `${t}: ids repetidos`);
  const ingIds = ids('ingredients');
  const recIds = ids('recipes');
  const ordIds = ids('orders');
  out.recipe_lines.forEach((l, i) => check(recIds.has(l.recipe_id as string) && ingIds.has(l.ingredient_id as string), `recipe_lines ${i + 1}: receta o ingrediente inexistente`));
  out.order_items.forEach((it, i) => {
    check(ordIds.has(it.order_id as string), `order_items ${i + 1}: pedido inexistente`);
    if (it.recipe_id !== null && !recIds.has(it.recipe_id as string)) it.recipe_id = null; // recipe was deleted: keep the item
  });
  return {
    app: BACKUP_APP,
    version: d.version as number,
    exported_at: typeof d.exported_at === 'string' ? d.exported_at.slice(0, 40) : '',
    settings: settingsFrom(d.settings),
    ...out,
  };
}

/** Replaces everything on this phone with the backup, atomically (all or nothing). */
export async function restoreBackup(db: SqlDb, backup: Backup): Promise<{ recipes: number; orders: number }> {
  await db.withTransactionAsync(async (tx) => {
    for (const t of [...TABLES].reverse()) await tx.runAsync(`DELETE FROM ${t}`);
    for (const t of TABLES) {
      const cols = COLS[t];
      for (const r of backup[t]) {
        await tx.runAsync(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => r[c] ?? null));
      }
    }
    for (const [k, v] of Object.entries(backup.settings)) {
      await tx.runAsync('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, JSON.stringify(v)]);
    }
    await tx.runAsync('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', ['onboarded', 'true']);
  });
  return { recipes: backup.recipes.length, orders: backup.orders.length };
}
