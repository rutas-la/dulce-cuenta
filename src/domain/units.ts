import { UnitCode } from './types';

export type Dimension = 'mass' | 'volume' | 'count';

interface UnitInfo {
  code: UnitCode;
  label: string;
  short: string;
  dim: Dimension;
  /** Size in the dimension's base unit (g, ml or u). */
  factor: number;
}

export const UNITS: UnitInfo[] = [
  { code: 'g', label: 'gramos', short: 'g', dim: 'mass', factor: 1 },
  { code: 'kg', label: 'kilos', short: 'kg', dim: 'mass', factor: 1000 },
  { code: 'lb', label: 'libras', short: 'lb', dim: 'mass', factor: 453.59237 },
  { code: 'oz', label: 'onzas', short: 'oz', dim: 'mass', factor: 28.349523125 },
  { code: 'ml', label: 'mililitros', short: 'ml', dim: 'volume', factor: 1 },
  { code: 'l', label: 'litros', short: 'l', dim: 'volume', factor: 1000 },
  { code: 'taza', label: 'tazas', short: 'taza', dim: 'volume', factor: 240 },
  { code: 'cda', label: 'cucharadas', short: 'cda', dim: 'volume', factor: 15 },
  { code: 'cdta', label: 'cucharaditas', short: 'cdta', dim: 'volume', factor: 5 },
  { code: 'u', label: 'unidades', short: 'u', dim: 'count', factor: 1 },
  { code: 'docena', label: 'docenas', short: 'docena', dim: 'count', factor: 12 },
];

const BY_CODE = new Map(UNITS.map((u) => [u.code, u]));

export function isUnit(code: unknown): code is UnitCode {
  return typeof code === 'string' && BY_CODE.has(code as UnitCode);
}

export function unitInfo(code: UnitCode): UnitInfo {
  const u = BY_CODE.get(code);
  if (!u) throw new Error(`Unidad desconocida: ${code}`);
  return u;
}

/** Units a recipe line can use for an ingredient bought in `unit` (same dimension, or mass↔volume with a density). */
export function compatibleUnits(unit: UnitCode, density: number | null): UnitCode[] {
  const dim = unitInfo(unit).dim;
  return UNITS.filter((u) => u.dim === dim || (density && density > 0 && dim !== 'count' && u.dim !== 'count')).map((u) => u.code);
}

/**
 * Converts qty from one unit to another. Weight and volume convert only with a density (g/ml).
 * Returns null when the units cannot be converted.
 */
export function convert(qty: number, from: UnitCode, to: UnitCode, density: number | null = null): number | null {
  const a = unitInfo(from);
  const b = unitInfo(to);
  if (!Number.isFinite(qty)) return null;
  if (a.dim === b.dim) return (qty * a.factor) / b.factor;
  if (!density || !(density > 0) || a.dim === 'count' || b.dim === 'count') return null;
  // to grams or millilitres first
  const base = qty * a.factor;
  const converted = a.dim === 'volume' ? base * density : base / density;
  return converted / b.factor;
}

/**
 * Parses a quantity typed by a person: "250", "1,5", "0.75", "1.000.000" (thousands), "1/2", "1 1/2".
 * Returns null when it is not a positive number.
 */
export function parseQuantity(input: string, unit?: UnitCode): number | null {
  const s = (input ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return null;
  const frac = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(s);
  if (frac) {
    const whole = frac[1] ? Number(frac[1]) : 0;
    const den = Number(frac[3]);
    if (!den) return null;
    const v = whole + Number(frac[2]) / den;
    return v > 0 && Number.isFinite(v) ? round6(v) : null;
  }
  if (!/^[0-9.,]+$/.test(s)) return null;
  let norm: string;
  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  if (dots && commas) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const thou = dec === '.' ? ',' : '.';
    const [intPart, fracPart, ...rest] = s.split(dec);
    if (rest.length || fracPart === undefined) return null;
    if (!validThousands(intPart, thou)) return null;
    norm = intPart.split(thou).join('') + '.' + fracPart;
  } else if (dots + commas > 1) {
    const sep = dots ? '.' : ',';
    if (!validThousands(s, sep)) return null;
    norm = s.split(sep).join('');
  } else if (dots + commas === 1) {
    const sep = dots ? '.' : ',';
    // A single separator is decimal for big units ("1,250 kg" = 1.25 kg in Argentina, "1.250 kg" in Mexico).
    // For small units nobody means 1.5 g or 1.5 eggs: "1.000 g" or "2,500 ml" are thousands.
    const [a, b] = s.split(sep);
    if (!b) return null;
    if (unit && SMALL.has(unit) && b.length === 3 && /^[1-9]\d{0,2}$/.test(a)) norm = a + b;
    else norm = (a || '0') + '.' + b;
  } else norm = s;
  if (!/^\d+(\.\d+)?$/.test(norm)) return null;
  const v = Number(norm);
  return v > 0 && Number.isFinite(v) && v < 1e9 ? round6(v) : null;
}

const SMALL = new Set<UnitCode>(['g', 'ml', 'u', 'oz', 'cda', 'cdta']);

function validThousands(s: string, sep: string): boolean {
  const groups = s.split(sep);
  return groups[0].length >= 1 && groups[0].length <= 3 && groups.slice(1).every((g) => /^\d{3}$/.test(g));
}

function round6(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

/** "1,5 kg", "250 g", "2 u" — trims useless decimals. */
export function formatQty(qty: number, unit?: UnitCode | string, locale = 'es'): string {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: qty >= 100 ? 0 : qty >= 10 ? 1 : 2 }).format(qty);
  if (!unit) return n;
  const u = BY_CODE.get(unit as UnitCode);
  return `${n} ${u ? u.short : unit}`;
}

/** Plain number for an input box: 1.5 → "1,5". */
export function qtyToInput(qty: number): string {
  return String(round6(qty)).replace('.', ',');
}

/** "porciones" → "porción", "unidades" → "unidad", "tortas" → "torta", "kg" → "kg". */
export function singular(word: string): string {
  const w = word.trim();
  const map: Record<string, string> = { unidades: 'unidad', porciones: 'porción', docenas: 'docena', u: 'unidad' };
  const lower = w.toLowerCase();
  if (map[lower]) return w[0] === w[0].toUpperCase() && w !== 'u' ? map[lower][0].toUpperCase() + map[lower].slice(1) : map[lower];
  if (/iones$/i.test(w)) return w.replace(/iones$/i, 'ión');
  if (/[^aeiou]es$/i.test(w) && /(d|l|r|n)es$/i.test(w)) return w.slice(0, -2);
  if (/[aeiou]s$/i.test(w)) return w.slice(0, -1);
  return w;
}
