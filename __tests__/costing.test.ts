import { costAll, costRecipe, lineCost, linesByRecipe, pricePerUnit, referenceUnit, roundUpTo } from '../src/domain/costing';
import { Ingredient, Recipe, RecipeLine, UnitCode } from '../src/domain/types';

const ts = '2026-12-01T00:00:00.000Z';
let n = 0;
function ing(p: Partial<Ingredient> & { unit: UnitCode; pack_qty: number; pack_price: number }): Ingredient {
  return { id: `ing-${++n}`, name: `I${n}`, kind: 'ingredient', density: null, created_at: ts, updated_at: ts, ...p };
}
function line(i: Ingredient, qty: number, unit: UnitCode, position = 0): RecipeLine {
  return { id: `l-${++n}`, recipe_id: 'r1', ingredient_id: i.id, qty, unit, position };
}
const recipe = (p: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', name: 'Torta', yield_qty: 1, yield_unit: 'tortas', labor_min: 0, oven_min: 0, margin_pct: 100, overhead_pct: 0,
  sale_price: null, notes: null, created_at: ts, updated_at: ts, ...p,
});
const rates = { hourlyRate: 0, ovenRate: 0, roundTo: 0 };

describe('pricePerUnit / referenceUnit', () => {
  const flour = ing({ unit: 'kg', pack_qty: 1, pack_price: 120000, density: 0.5 }); // $1200 / kg
  it('prices any compatible unit', () => {
    expect(pricePerUnit(flour, 'kg')).toBe(120000);
    expect(pricePerUnit(flour, 'g')).toBeCloseTo(120, 9);
    expect(pricePerUnit(flour, 'taza')).toBeCloseTo(14400, 6); // 120 g
    expect(pricePerUnit({ ...flour, density: null }, 'taza')).toBeNull();
    expect(pricePerUnit({ ...flour, pack_qty: 0 }, 'kg')).toBeNull();
  });
  it('handles packs of several units', () => {
    const butter = ing({ unit: 'g', pack_qty: 200, pack_price: 310000 }); // $3100 / 200 g
    expect(pricePerUnit(butter, 'kg')).toBeCloseTo(1550000, 6);
    const eggs = ing({ unit: 'u', pack_qty: 12, pack_price: 360000 });
    expect(pricePerUnit(eggs, 'u')).toBe(30000);
    expect(pricePerUnit(eggs, 'docena')).toBe(360000);
  });
  it('referenceUnit', () => {
    expect(referenceUnit('g')).toBe('kg');
    expect(referenceUnit('ml')).toBe('l');
    expect(referenceUnit('taza')).toBe('l');
    expect(referenceUnit('u')).toBe('u');
    expect(referenceUnit('docena')).toBe('docena');
    expect(referenceUnit('oz')).toBe('lb');
  });
});

describe('lineCost', () => {
  it('flags missing ingredients and incompatible units', () => {
    const i = ing({ unit: 'kg', pack_qty: 1, pack_price: 1000 });
    expect(lineCost(line(i, 1, 'kg'), undefined).problem).toBe('missing_ingredient');
    expect(lineCost(line(i, 1, 'taza'), i).problem).toBe('incompatible_units');
    expect(lineCost(line(i, 1, 'u'), i)).toMatchObject({ problem: 'incompatible_units', cost: 0 });
    expect(lineCost(line(i, 250, 'g'), i)).toMatchObject({ problem: null, cost: 250 });
  });
});

describe('roundUpTo', () => {
  it.each([
    [123, 0, 123],
    [123.2, 0, 124],
    [123.2, 1, 124],
    [123, 100, 200],
    [100, 100, 100],
    [100.0000000001, 100, 100],
    [0, 100, 0],
    [-5, 100, 0],
    [NaN, 100, 0],
    [1234500, 10000, 1240000],
  ])('%d step %d -> %d', (v, step, out) => expect(roundUpTo(v, step)).toBe(out));
});

describe('costRecipe', () => {
  const flour = ing({ name: 'Harina', unit: 'kg', pack_qty: 1, pack_price: 120000, density: 0.5 });
  const butter = ing({ name: 'Manteca', unit: 'g', pack_qty: 200, pack_price: 310000 });
  const eggs = ing({ name: 'Huevos', unit: 'u', pack_qty: 12, pack_price: 360000 });
  const box = ing({ name: 'Caja', kind: 'packaging', unit: 'u', pack_qty: 1, pack_price: 120000 });
  const map = new Map([flour, butter, eggs, box].map((i) => [i.id, i]));
  const lines = [line(flour, 300, 'g'), line(butter, 150, 'g'), line(eggs, 4, 'u'), line(box, 1, 'u')];
  // 300 g flour = 36000; 150 g butter = 232500; 4 eggs = 120000; box = 120000

  it('adds ingredients, packaging, overhead, labor and oven and the parts add up to the total', () => {
    const c = costRecipe(recipe({ overhead_pct: 10, labor_min: 90, oven_min: 45 }), lines, map, { hourlyRate: 500000, ovenRate: 120000, roundTo: 0 });
    expect(c.ingredients).toBe(388500);
    expect(c.packaging).toBe(120000);
    expect(c.overhead).toBe(50850);
    expect(c.labor).toBe(750000);
    expect(c.oven).toBe(90000);
    expect(c.total).toBe(388500 + 120000 + 50850 + 750000 + 90000);
    expect(c.perUnit).toBe(c.total);
    expect(c.suggestedPerUnit).toBe(c.total * 2);
    expect(c.health).toBe('unset');
    expect(c.problems).toBe(0);
  });

  it('divides by the yield and rounds the suggested price up to the step', () => {
    const c = costRecipe(recipe({ yield_qty: 12 }), lines, map, { ...rates, roundTo: 10000 });
    expect(c.total).toBe(508500);
    expect(c.perUnit).toBe(Math.round(508500 / 12)); // 42375
    expect(c.suggestedPerUnit).toBe(90000); // 84750 -> 90000
    expect(c.pricePerUnit).toBe(90000);
    expect(c.profitPerUnit).toBe(90000 - 42375);
  });

  it('judges the baker’s own price: loss, low, ok', () => {
    const base = { yield_qty: 1, margin_pct: 100 };
    const total = 508500;
    expect(costRecipe(recipe({ ...base, sale_price: total - 1 }), lines, map, rates).health).toBe('loss');
    expect(costRecipe(recipe({ ...base, sale_price: total }), lines, map, rates).health).toBe('low');
    expect(costRecipe(recipe({ ...base, sale_price: total * 2 - 1 }), lines, map, rates).health).toBe('low');
    expect(costRecipe(recipe({ ...base, sale_price: total * 2 }), lines, map, rates).health).toBe('ok');
    const own = costRecipe(recipe({ ...base, sale_price: 600000 }), lines, map, rates);
    expect(own.pricePerUnit).toBe(600000);
    expect(own.marginOnPrice).toBeCloseTo((600000 - total) / 600000, 9);
    expect(own.markupPct).toBeCloseTo(((600000 - total) / total) * 100, 9);
  });

  it('a free price of zero is a loss, and zero cost gives no markup', () => {
    const c = costRecipe(recipe({ sale_price: 0 }), lines, map, rates);
    expect(c.health).toBe('loss');
    expect(c.marginOnPrice).toBeNull();
    const empty = costRecipe(recipe(), [], map, rates);
    expect(empty.total).toBe(0);
    expect(empty.markupPct).toBeNull();
    expect(empty.suggestedPerUnit).toBe(0);
  });

  it('ignores problem lines in the cost but counts them', () => {
    const bad = [...lines, line(flour, 1, 'u'), { ...line(flour, 1, 'kg'), ingredient_id: 'gone' }];
    const c = costRecipe(recipe(), bad, map, rates);
    expect(c.problems).toBe(2);
    expect(c.total).toBe(508500);
    // even with a good own price, an incomplete cost is never called healthy
    expect(costRecipe(recipe({ sale_price: 99999999 }), bad, map, rates).health).toBe('review');
  });

  it('uses density for cups of flour', () => {
    const c = costRecipe(recipe(), [line(flour, 2, 'taza')], map, rates); // 240 g = 28800
    expect(c.ingredients).toBe(28800);
  });

  it('negative inputs from corrupt data never make costs negative', () => {
    const c = costRecipe(recipe({ overhead_pct: -50, labor_min: -10, oven_min: -10, margin_pct: -100, yield_qty: 0 }), lines, map, { hourlyRate: 1000, ovenRate: 1000, roundTo: 0 });
    expect(c.overhead).toBe(0);
    expect(c.labor).toBe(0);
    expect(c.oven).toBe(0);
    expect(c.perUnit).toBe(508500);
    expect(c.suggestedPerUnit).toBe(508500);
  });

  it('property: total equals sum of parts and suggested >= cost per unit for random recipes', () => {
    for (let k = 0; k < 300; k++) {
      const ls = lines.map((l) => ({ ...l, qty: Math.round(Math.random() * 1000 * 100) / 100 + 0.01 }));
      const r = recipe({
        yield_qty: 1 + Math.floor(Math.random() * 40), overhead_pct: Math.random() * 30, labor_min: Math.floor(Math.random() * 300),
        oven_min: Math.floor(Math.random() * 120), margin_pct: Math.random() * 200,
      });
      const c = costRecipe(r, ls, map, { hourlyRate: 400000, ovenRate: 90000, roundTo: [0, 100, 1000, 10000][k % 4] });
      expect(c.total).toBe(c.ingredients + c.packaging + c.overhead + c.labor + c.oven);
      expect(c.suggestedPerUnit).toBeGreaterThanOrEqual(c.total / r.yield_qty - 1e-9);
      for (const v of [c.total, c.perUnit, c.suggestedPerUnit]) expect(Number.isInteger(v)).toBe(true);
    }
  });
});

describe('costAll / linesByRecipe', () => {
  it('costs every recipe with its own lines in order', () => {
    const i = ing({ unit: 'g', pack_qty: 1, pack_price: 10 });
    const a = recipe({ id: 'a' });
    const b = recipe({ id: 'b', yield_qty: 2 });
    const ls: RecipeLine[] = [
      { id: 'x2', recipe_id: 'a', ingredient_id: i.id, qty: 2, unit: 'g', position: 1 },
      { id: 'x1', recipe_id: 'a', ingredient_id: i.id, qty: 1, unit: 'g', position: 0 },
      { id: 'y1', recipe_id: 'b', ingredient_id: i.id, qty: 10, unit: 'g', position: 0 },
    ];
    expect(linesByRecipe(ls).get('a')!.map((l) => l.id)).toEqual(['x1', 'x2']);
    const m = costAll([a, b, recipe({ id: 'c' })], ls, [i], rates);
    expect(m.get('a')!.total).toBe(30);
    expect(m.get('b')!.perUnit).toBe(50);
    expect(m.get('c')!.total).toBe(0);
  });
});
