import { Cents, Ingredient, Recipe, RecipeLine, UnitCode } from './types';
import { convert, unitInfo } from './units';

export interface CostRates {
  /** What the baker's hour of work is worth, per hour. */
  hourlyRate: Cents;
  /** Gas or electricity of the oven, per hour of use. */
  ovenRate: Cents;
  /** Suggested prices are rounded UP to this step (minor units). 0 or 1 = no rounding. */
  roundTo: Cents;
}

export type LineProblem = 'missing_ingredient' | 'incompatible_units';

export interface LineCost {
  line: RecipeLine;
  ingredient: Ingredient | null;
  /** Exact cost, not rounded. */
  cost: number;
  problem: LineProblem | null;
}

/** review = some ingredient could not be costed, so the cost is incomplete. */
export type PriceHealth = 'unset' | 'loss' | 'low' | 'ok' | 'review';

export interface RecipeCost {
  lines: LineCost[];
  ingredients: Cents;
  packaging: Cents;
  overhead: Cents;
  labor: Cents;
  oven: Cents;
  /** Whole batch; always equals the sum of the five parts above. */
  total: Cents;
  perUnit: Cents;
  /** Price per unit that meets the recipe's profit target, rounded up to `roundTo`. */
  suggestedPerUnit: Cents;
  /** The price charged per unit: the baker's own price, or the suggested one. */
  pricePerUnit: Cents;
  profitPerUnit: Cents;
  /** Profit as a share of the price (what accountants call margin), 0–1. Null when price is 0. */
  marginOnPrice: number | null;
  /** Profit as a share of the cost (markup), in percent. Null when cost is 0. */
  markupPct: number | null;
  health: PriceHealth;
  problems: number;
}

/** Cost of one package unit (e.g. price of 1 kg) given how the ingredient is bought. */
export function pricePerUnit(ing: Pick<Ingredient, 'unit' | 'pack_qty' | 'pack_price' | 'density'>, unit: UnitCode): number | null {
  if (!(ing.pack_qty > 0)) return null;
  const inPack = convert(1, unit, ing.unit, ing.density);
  if (inPack === null) return null;
  return (inPack / ing.pack_qty) * ing.pack_price;
}

/** The unit a person expects to see an ingredient price in: per kg, per litre, per unit. */
export function referenceUnit(unit: UnitCode): UnitCode {
  const dim = unitInfo(unit).dim;
  if (unit === 'lb' || unit === 'oz') return 'lb';
  return dim === 'mass' ? 'kg' : dim === 'volume' ? 'l' : unit === 'docena' ? 'docena' : 'u';
}

export function lineCost(line: RecipeLine, ing: Ingredient | undefined | null): LineCost {
  if (!ing) return { line, ingredient: null, cost: 0, problem: 'missing_ingredient' };
  const p = pricePerUnit(ing, line.unit);
  if (p === null) return { line, ingredient: ing, cost: 0, problem: 'incompatible_units' };
  return { line, ingredient: ing, cost: p * line.qty, problem: null };
}

export function roundUpTo(value: number, step: Cents): Cents {
  if (!Number.isFinite(value) || value <= 0) return 0;
  // tolerate float noise such as 1000.0000000001
  const v = Math.round(value * 1e6) / 1e6;
  if (!step || step <= 1) return Math.ceil(v);
  return Math.ceil(v / step) * step;
}

export function costRecipe(
  recipe: Pick<Recipe, 'yield_qty' | 'labor_min' | 'oven_min' | 'margin_pct' | 'overhead_pct' | 'sale_price'>,
  lines: RecipeLine[],
  ingredients: Map<string, Ingredient>,
  rates: CostRates,
): RecipeCost {
  const costs = lines.map((l) => lineCost(l, ingredients.get(l.ingredient_id)));
  let ing = 0;
  let pack = 0;
  for (const c of costs) {
    if (c.ingredient?.kind === 'packaging') pack += c.cost;
    else ing += c.cost;
  }
  const ingredientsC = Math.round(ing);
  const packagingC = Math.round(pack);
  const overhead = Math.round(((ing + pack) * Math.max(0, recipe.overhead_pct)) / 100);
  const labor = Math.round((Math.max(0, recipe.labor_min) / 60) * rates.hourlyRate);
  const oven = Math.round((Math.max(0, recipe.oven_min) / 60) * rates.ovenRate);
  const total = ingredientsC + packagingC + overhead + labor + oven;
  const yieldQty = recipe.yield_qty > 0 ? recipe.yield_qty : 1;
  const exactPerUnit = total / yieldQty;
  const perUnit = Math.round(exactPerUnit);
  const target = exactPerUnit * (1 + Math.max(0, recipe.margin_pct) / 100);
  const suggestedPerUnit = roundUpTo(target, rates.roundTo);
  const pricePerUnitC = recipe.sale_price ?? suggestedPerUnit;
  const profitPerUnit = pricePerUnitC - perUnit;
  let health: PriceHealth = 'unset';
  if (recipe.sale_price !== null && recipe.sale_price !== undefined) {
    if (recipe.sale_price < exactPerUnit) health = 'loss';
    else if (recipe.sale_price + 0.5 < target) health = 'low';
    else health = 'ok';
  }
  const problems = costs.filter((c) => c.problem).length;
  if (problems > 0) health = 'review';
  return {
    lines: costs,
    ingredients: ingredientsC,
    packaging: packagingC,
    overhead,
    labor,
    oven,
    total,
    perUnit,
    suggestedPerUnit,
    pricePerUnit: pricePerUnitC,
    profitPerUnit,
    marginOnPrice: pricePerUnitC > 0 ? profitPerUnit / pricePerUnitC : null,
    markupPct: perUnit > 0 ? (profitPerUnit / perUnit) * 100 : null,
    health,
    problems,
  };
}

/** Groups recipe lines by recipe id, sorted by position. */
export function linesByRecipe(lines: RecipeLine[]): Map<string, RecipeLine[]> {
  const m = new Map<string, RecipeLine[]>();
  for (const l of lines) {
    const arr = m.get(l.recipe_id) ?? [];
    arr.push(l);
    m.set(l.recipe_id, arr);
  }
  for (const arr of m.values()) arr.sort((a, b) => a.position - b.position);
  return m;
}

export function costAll(recipes: Recipe[], lines: RecipeLine[], ingredients: Ingredient[], rates: CostRates): Map<string, RecipeCost> {
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const byRecipe = linesByRecipe(lines);
  return new Map(recipes.map((r) => [r.id, costRecipe(r, byRecipe.get(r.id) ?? [], ingMap, rates)]));
}
