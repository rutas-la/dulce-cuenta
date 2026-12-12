export type ISODate = string; // YYYY-MM-DD
export type Cents = number; // integer amount in minor units of the business currency

export type UnitCode = 'g' | 'kg' | 'lb' | 'oz' | 'ml' | 'l' | 'taza' | 'cda' | 'cdta' | 'u' | 'docena';
export type IngredientKind = 'ingredient' | 'packaging';

export interface Ingredient {
  id: string;
  name: string;
  kind: IngredientKind;
  /** Unit the package is bought in (e.g. 'kg'). */
  unit: UnitCode;
  /** Package size in `unit` (e.g. 1 for "1 kg", 0.5 for "500 g bought as kg", 12 for "12 u"). */
  pack_qty: number;
  /** Price paid for one package. */
  pack_price: Cents;
  /** Optional grams per millilitre, to mix weight and volume (e.g. 1 cup of flour = 120 g → 0.5). */
  density: number | null;
  created_at: string;
  updated_at: string;
}

export interface Recipe {
  id: string;
  name: string;
  /** How many sale units one batch makes (e.g. 12 cupcakes, 1 cake, 20 porciones). */
  yield_qty: number;
  yield_unit: string;
  labor_min: number;
  oven_min: number;
  /** Profit target as a markup over total cost, in percent (100 = double the cost). */
  margin_pct: number;
  /** Small things and waste, as a percent over ingredients + packaging. */
  overhead_pct: number;
  /** Price the baker actually charges per sale unit, if set. */
  sale_price: Cents | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeLine {
  id: string;
  recipe_id: string;
  ingredient_id: string;
  qty: number;
  unit: UnitCode;
  position: number;
}

export type OrderStatus = 'quote' | 'confirmed' | 'delivered' | 'cancelled';

export interface Order {
  id: string;
  customer: string;
  phone: string | null;
  due_date: ISODate;
  due_time: string | null;
  status: OrderStatus;
  delivery_fee: Cents;
  discount: Cents;
  paid: Cents;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  recipe_id: string | null;
  description: string;
  qty: number;
  unit_price: Cents;
  /** Cost per unit when the item was added, so old orders keep their real profit. */
  unit_cost: Cents;
  position: number;
}
