export const FREE_RECIPE_LIMIT = 5;

export const PRICING = {
  monthlyUSD: 2.99,
  yearlyUSD: 19.99,
  entitlement: 'pro',
  productIds: { monthly: 'dulce_pro_mensual', yearly: 'dulce_pro_anual' },
} as const;

export type Feature = 'unlimited_recipes' | 'shopping_list' | 'pdf_quote' | 'csv_export' | 'month_history';

export const PRO_FEATURES: Record<Feature, string> = {
  unlimited_recipes: 'Recetas ilimitadas',
  shopping_list: 'Lista de compras automática para tus pedidos',
  pdf_quote: 'Presupuesto en PDF con tu marca',
  month_history: 'Ganancias de meses anteriores',
  csv_export: 'Exportar pedidos a Excel (CSV)',
};

export function canAddRecipe(currentCount: number, isPro: boolean): boolean {
  return isPro || currentCount < FREE_RECIPE_LIMIT;
}

export function hasFeature(feature: Feature, isPro: boolean): boolean {
  return isPro || !(feature in PRO_FEATURES);
}
