import { Platform } from 'react-native';
import { Repo } from '../data/repo';
import { addDays, todayISO } from '../domain/dates';
import { costRecipe } from '../domain/costing';
import { UnitCode } from '../domain/types';

/** Web-only demo data (the web build is a public demo for screenshots and previews). */
export async function maybeSeedDemo(repo: Repo): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if ((await repo.listIngredients()).length > 0 || (await repo.getSettings()).onboarded) return;
  await seedDemo(repo, todayISO());
}

const $ = (pesos: number) => Math.round(pesos * 100);

export async function seedDemo(repo: Repo, t: string): Promise<void> {
  const settings = await repo.saveSettings({
    businessName: 'Dulces de Lu', currency: 'ARS', countryCode: '54', hourlyRate: $(5000), ovenRate: $(1200), roundTo: $(100),
    defaultMargin: 80, defaultOverhead: 10, depositPct: 50, lastBackupAt: t, onboarded: true,
  });
  const ing: Record<string, string> = {};
  const add = async (key: string, name: string, unit: UnitCode, qty: number, price: number, extra: { kind?: 'packaging'; cup?: number } = {}) => {
    const i = await repo.createIngredient({ name, unit, pack_qty: qty, pack_price: $(price), kind: extra.kind, density: extra.cup ? extra.cup / 240 : null });
    ing[key] = i.id;
  };
  await add('harina', 'Harina 0000', 'kg', 1, 1200, { cup: 120 });
  await add('azucar', 'Azúcar', 'kg', 1, 1500, { cup: 200 });
  await add('manteca', 'Manteca', 'g', 200, 3100);
  await add('huevos', 'Huevos', 'u', 12, 3600);
  await add('leche', 'Leche', 'l', 1, 1400);
  await add('cacao', 'Cacao amargo', 'g', 200, 4500, { cup: 100 });
  await add('chocolate', 'Chocolate cobertura', 'kg', 1, 18000);
  await add('ddl', 'Dulce de leche repostero', 'kg', 1, 5500);
  await add('crema', 'Crema de leche', 'ml', 200, 2200);
  await add('maicena', 'Fécula de maíz', 'g', 500, 1300);
  await add('polvo', 'Polvo de hornear', 'g', 100, 900);
  await add('vainilla', 'Esencia de vainilla', 'ml', 100, 1500);
  await add('coco', 'Coco rallado', 'g', 100, 1600);
  await add('caja', 'Caja para torta', 'u', 1, 1200, { kind: 'packaging' });
  await add('pirotin', 'Pirotines', 'u', 100, 2500, { kind: 'packaging' });
  await add('bolsa', 'Bolsitas celofán', 'u', 50, 1800, { kind: 'packaging' });

  const recipe = async (r: { name: string; yield_qty: number; yield_unit: string; labor: number; oven: number; margin?: number; sale?: number }, lines: [string, number, UnitCode][]) => {
    const rec = await repo.createRecipe(
      { name: r.name, yield_qty: r.yield_qty, yield_unit: r.yield_unit, labor_min: r.labor, oven_min: r.oven, margin_pct: r.margin, sale_price: r.sale ? $(r.sale) : null },
      { margin: settings.defaultMargin, overhead: settings.defaultOverhead },
    );
    for (const [k, q, u] of lines) await repo.addLine(rec.id, { ingredient_id: ing[k], qty: q, unit: u });
    return rec;
  };
  const torta = await recipe({ name: 'Torta de chocolate rellena', yield_qty: 1, yield_unit: 'tortas', labor: 150, oven: 50, sale: 32000 }, [
    ['harina', 300, 'g'], ['azucar', 300, 'g'], ['cacao', 60, 'g'], ['huevos', 4, 'u'], ['manteca', 150, 'g'], ['leche', 250, 'ml'],
    ['polvo', 15, 'g'], ['ddl', 500, 'g'], ['chocolate', 200, 'g'], ['crema', 200, 'ml'], ['caja', 1, 'u'],
  ]);
  const cupcakes = await recipe({ name: 'Cupcakes de vainilla', yield_qty: 12, yield_unit: 'unidades', labor: 60, oven: 25, sale: 1500 }, [
    ['harina', 1.5, 'taza'], ['azucar', 1, 'taza'], ['huevos', 2, 'u'], ['manteca', 110, 'g'], ['leche', 120, 'ml'], ['polvo', 8, 'g'],
    ['vainilla', 5, 'ml'], ['crema', 200, 'ml'], ['pirotin', 12, 'u'],
  ]);
  const alfajores = await recipe({ name: 'Alfajores de maicena', yield_qty: 24, yield_unit: 'unidades', labor: 90, oven: 15 }, [
    ['maicena', 300, 'g'], ['harina', 200, 'g'], ['manteca', 200, 'g'], ['azucar', 150, 'g'], ['huevos', 3, 'u'], ['polvo', 10, 'g'],
    ['vainilla', 5, 'ml'], ['ddl', 400, 'g'], ['coco', 50, 'g'], ['bolsa', 24, 'u'],
  ]);
  await recipe({ name: 'Brownie', yield_qty: 16, yield_unit: 'porciones', labor: 40, oven: 30, sale: 1800 }, [
    ['chocolate', 200, 'g'], ['manteca', 150, 'g'], ['azucar', 250, 'g'], ['huevos', 4, 'u'], ['harina', 100, 'g'], ['bolsa', 16, 'u'],
  ]);

  const [ings, recipes, lines] = await Promise.all([repo.listIngredients(), repo.listRecipes(), repo.listLines()]);
  const ingMap = new Map(ings.map((i) => [i.id, i]));
  const rates = { hourlyRate: settings.hourlyRate, ovenRate: settings.ovenRate, roundTo: settings.roundTo };
  const cost = (id: string) => {
    const r = recipes.find((x) => x.id === id)!;
    return costRecipe(r, lines.filter((l) => l.recipe_id === id).sort((a, b) => a.position - b.position), ingMap, rates);
  };
  const order = async (
    o: { customer: string; phone?: string; days: number; time?: string; status: 'quote' | 'confirmed' | 'delivered' | 'cancelled'; paid?: number; fee?: number; notes?: string },
    its: [string, number, string?][],
  ) => {
    const created = await repo.createOrder({
      customer: o.customer, phone: o.phone, due_date: addDays(t, o.days), due_time: o.time ?? null, status: o.status, paid: o.paid ? $(o.paid) : 0,
      delivery_fee: o.fee ? $(o.fee) : 0, notes: o.notes,
    });
    for (const [rid, qty, desc] of its) {
      const c = cost(rid);
      await repo.addItem(created.id, { recipe_id: rid, description: desc ?? recipes.find((r) => r.id === rid)!.name, qty, unit_price: c.pricePerUnit, unit_cost: c.perUnit });
    }
  };
  await order({ customer: 'Marta Gómez', phone: '11 5555-1234', days: 0, time: '18:00', status: 'confirmed', paid: 16000, notes: 'Cartel "Feliz cumple Sofi"' }, [[torta.id, 1]]);
  await order({ customer: 'Jardín Los Patitos', phone: '11 4444-9876', days: 1, time: '09:30', status: 'confirmed', paid: 15000, fee: 2500 }, [[cupcakes.id, 24], [alfajores.id, 24]]);
  await order({ customer: 'Carla (oficina)', phone: '11 3333-2222', days: 3, status: 'confirmed' }, [[alfajores.id, 48]]);
  await order({ customer: 'Diego Fernández', phone: '11 2222-7777', days: 9, time: '16:00', status: 'quote' }, [[torta.id, 1], [cupcakes.id, 12]]);
  await order({ customer: 'Lorena Suárez', phone: '11 6666-1111', days: -2, status: 'delivered', paid: 32000 }, [[torta.id, 1]]);
  await order({ customer: 'Club Atlético', days: -5, status: 'delivered', paid: 20000 }, [[cupcakes.id, 30], [alfajores.id, 12]]);
  await order({ customer: 'Pablo Ruiz', phone: '11 7777-3333', days: -8, status: 'delivered', paid: 18000 }, [[alfajores.id, 36]]);
}
