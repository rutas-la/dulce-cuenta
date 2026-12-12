export type SqlParams = (string | number | null)[];

/** Raw async SQL connection: expo-sqlite (app) or better-sqlite3 (tests). */
export interface RawDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlParams): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, params?: SqlParams): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: SqlParams): Promise<T | null>;
}

/**
 * Serialized database handle. Every statement and every transaction runs one at a time,
 * so a user write can never slip into (or be rolled back with) a transaction that is still running (e.g. a backup restore).
 * Inside a transaction, use the `tx` handle passed to the callback.
 */
export interface SqlDb extends RawDb {
  withTransactionAsync(fn: (tx: SqlDb) => Promise<void>): Promise<void>;
}

export function serialized(raw: RawDb): SqlDb {
  let tail: Promise<unknown> = Promise.resolve();
  const lock = <T>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
  let sp = 0;
  const txHandle = (depth: number): SqlDb => ({
    execAsync: (sql) => raw.execAsync(sql),
    runAsync: (sql, p) => raw.runAsync(sql, p),
    getAllAsync: (sql, p) => raw.getAllAsync(sql, p),
    getFirstAsync: (sql, p) => raw.getFirstAsync(sql, p),
    withTransactionAsync: async (fn) => {
      const name = `sp_${depth}_${sp++}`;
      await raw.execAsync(`SAVEPOINT ${name}`);
      try {
        await fn(txHandle(depth + 1));
        await raw.execAsync(`RELEASE ${name}`);
      } catch (e) {
        await raw.execAsync(`ROLLBACK TO ${name}`);
        await raw.execAsync(`RELEASE ${name}`);
        throw e;
      }
    },
  });
  return {
    execAsync: (sql) => lock(() => raw.execAsync(sql)),
    runAsync: (sql, p) => lock(() => raw.runAsync(sql, p)),
    getAllAsync: (sql, p) => lock(() => raw.getAllAsync(sql, p)),
    getFirstAsync: (sql, p) => lock(() => raw.getFirstAsync(sql, p)),
    withTransactionAsync: (fn) =>
      lock(async () => {
        await raw.execAsync('BEGIN IMMEDIATE');
        try {
          await fn(txHandle(1));
          await raw.execAsync('COMMIT');
        } catch (e) {
          await raw.execAsync('ROLLBACK');
          throw e;
        }
      }),
  };
}

export const SCHEMA_VERSION = 1;

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS ingredients (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'ingredient' CHECK (kind IN ('ingredient','packaging')),
    unit TEXT NOT NULL,
    pack_qty REAL NOT NULL CHECK (pack_qty > 0),
    pack_price INTEGER NOT NULL CHECK (pack_price >= 0),
    density REAL CHECK (density IS NULL OR density > 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    yield_qty REAL NOT NULL CHECK (yield_qty > 0),
    yield_unit TEXT NOT NULL,
    labor_min INTEGER NOT NULL DEFAULT 0 CHECK (labor_min >= 0),
    oven_min INTEGER NOT NULL DEFAULT 0 CHECK (oven_min >= 0),
    margin_pct REAL NOT NULL DEFAULT 100 CHECK (margin_pct >= 0),
    overhead_pct REAL NOT NULL DEFAULT 10 CHECK (overhead_pct >= 0),
    sale_price INTEGER CHECK (sale_price IS NULL OR sale_price >= 0),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recipe_lines (
    id TEXT PRIMARY KEY NOT NULL,
    recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    ingredient_id TEXT NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    qty REAL NOT NULL CHECK (qty > 0),
    unit TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_lines_recipe ON recipe_lines(recipe_id);
  CREATE INDEX IF NOT EXISTS idx_lines_ingredient ON recipe_lines(ingredient_id);
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY NOT NULL,
    customer TEXT NOT NULL,
    phone TEXT,
    due_date TEXT NOT NULL,
    due_time TEXT,
    status TEXT NOT NULL DEFAULT 'quote' CHECK (status IN ('quote','confirmed','delivered','cancelled')),
    delivery_fee INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
    discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
    paid INTEGER NOT NULL DEFAULT 0 CHECK (paid >= 0),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_orders_due ON orders(due_date);
  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY NOT NULL,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
    description TEXT NOT NULL,
    qty REAL NOT NULL CHECK (qty > 0),
    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
    unit_cost INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

export async function migrate(db: SqlDb): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(MIGRATIONS[v]);
    });
    await db.execAsync(`PRAGMA user_version = ${v + 1}`);
  }
}
