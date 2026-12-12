import { Redirect, router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { formatMoney, moneyInput, parseAmountOrZero } from '../domain/money';
import { canAddRecipe } from '../domain/plan';
import { Recipe } from '../domain/types';
import { parseQuantity, qtyToInput } from '../domain/units';
import { useApp } from '../state/AppContext';
import { Button, Chip, Field, s } from './ui';
import { useSubmit } from './useSubmit';

const YIELD_UNITS = ['unidades', 'porciones', 'tortas', 'docenas', 'kg', 'frascos', 'cajas'];

function parseInt0(t: string, max: number): number | null {
  const v = t.trim() === '' ? 0 : Number(t.trim());
  return Number.isInteger(v) && v >= 0 && v <= max ? v : null;
}

function parsePct(t: string): number | null {
  const v = Number(t.trim().replace(',', '.').replace('%', ''));
  return t.trim() !== '' && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : null;
}

export function RecipeForm({ recipe }: { recipe?: Recipe }) {
  const { repo, reload, settings, recipes, isPro } = useApp();
  const [name, setName] = useState(recipe?.name ?? '');
  const [yieldQty, setYieldQty] = useState(recipe ? qtyToInput(recipe.yield_qty) : '1');
  const [yieldUnit, setYieldUnit] = useState(recipe?.yield_unit ?? 'unidades');
  const [labor, setLabor] = useState(recipe ? String(recipe.labor_min) : '');
  const [oven, setOven] = useState(recipe ? String(recipe.oven_min) : '');
  const [margin, setMargin] = useState(String(recipe?.margin_pct ?? settings.defaultMargin));
  const [overhead, setOverhead] = useState(String(recipe?.overhead_pct ?? settings.defaultOverhead));
  const [sale, setSale] = useState(moneyInput(recipe?.sale_price, settings.currency));
  const [notes, setNotes] = useState(recipe?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useSubmit();
  // Decided once on open: creating the 5th recipe must not bounce to the paywall on the re-render that follows
  const [allowed] = useState(() => Boolean(recipe) || canAddRecipe(recipes.length, isPro));

  const saveNow = async () => {
    const e: Record<string, string> = {};
    const y = parseQuantity(yieldQty, 'u');
    const l = parseInt0(labor, 10000);
    const o = parseInt0(oven, 10000);
    const m = parsePct(margin);
    const oh = parsePct(overhead);
    const sp = sale.trim() ? parseAmountOrZero(sale, settings.currency) : null;
    if (!name.trim()) e.name = 'Escribe el nombre de la receta';
    if (!y) e.yield = 'Escribe cuánto rinde (ej.: 12)';
    if (l === null) e.labor = 'Minutos enteros, ej.: 90';
    if (o === null) e.oven = 'Minutos enteros, ej.: 45';
    if (m === null) e.margin = 'Entre 0 y 1000';
    if (oh === null) e.overhead = 'Entre 0 y 1000';
    if (sale.trim() && sp === null) e.sale = 'Escribe un precio válido o déjalo vacío';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      const input = { name, yield_qty: y!, yield_unit: yieldUnit, labor_min: l!, oven_min: o!, margin_pct: m!, overhead_pct: oh!, sale_price: sp, notes };
      if (recipe) {
        await repo.updateRecipe(recipe.id, input);
        await reload();
        router.back();
      } else {
        const r = await repo.createRecipe(input);
        await reload();
        router.replace(`/recipe/${r.id}`);
      }
    } catch (err) {
      Alert.alert('No se pudo guardar', err instanceof Error ? err.message : '');
    }
  };

  const save = () => run(saveNow);

  if (!allowed) return <Redirect href={{ pathname: '/paywall', params: { reason: 'recipes' } }} />;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Field testID="recipe-name" label="Nombre" value={name} onChangeText={setName} maxLength={80} error={errors.name} placeholder="Ej.: Torta de chocolate" />
        <Field testID="yield-qty" label="¿Cuánto rinde?" value={yieldQty} onChangeText={setYieldQty} keyboardType="decimal-pad" error={errors.yield} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6, marginBottom: 8 }}>
          {YIELD_UNITS.map((u) => (
            <Chip key={u} testID={`yield-${u}`} label={u} active={yieldUnit === u} onPress={() => setYieldUnit(u)} />
          ))}
        </View>
        <Text style={[s.muted, { marginBottom: 14, fontSize: 13 }]}>
          El precio se calcula por cada una de estas unidades. Ej.: una torta que vendes entera rinde 1 torta; una de cupcakes rinde 12 unidades.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field testID="labor-min" label="Minutos de trabajo" value={labor} onChangeText={setLabor} keyboardType="number-pad" maxLength={5} error={errors.labor} placeholder="0" />
          </View>
          <View style={{ flex: 1 }}>
            <Field testID="oven-min" label="Minutos de horno" value={oven} onChangeText={setOven} keyboardType="number-pad" maxLength={5} error={errors.oven} placeholder="0" />
          </View>
        </View>
        {!settings.hourlyRate || !settings.ovenRate ? (
          <Text style={[s.muted, { marginTop: -6, marginBottom: 12, fontSize: 13 }]}>
            Para que sumen al costo, configura tu valor hora y el gasto del horno en Ajustes.
          </Text>
        ) : (
          <Text style={[s.muted, { marginTop: -6, marginBottom: 12, fontSize: 13 }]}>
            Tu hora: {formatMoney(settings.hourlyRate, settings.currency)} · Horno: {formatMoney(settings.ovenRate, settings.currency)} por hora.
          </Text>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field testID="margin" label="Ganancia sobre el costo (%)" value={margin} onChangeText={setMargin} keyboardType="decimal-pad" maxLength={6} error={errors.margin} />
          </View>
          <View style={{ flex: 1 }}>
            <Field testID="overhead" label="Imprevistos y merma (%)" value={overhead} onChangeText={setOverhead} keyboardType="decimal-pad" maxLength={6} error={errors.overhead} />
          </View>
        </View>
        <Field
          testID="sale-price"
          label="¿A cuánto lo vendes hoy? (por unidad, opcional)"
          value={sale}
          onChangeText={setSale}
          keyboardType="decimal-pad"
          error={errors.sale}
          hint="Si lo dejas vacío usamos el precio sugerido. Si lo completas, te avisamos cuando deje de darte ganancia."
        />
        <Field testID="recipe-notes" label="Notas (opcional)" value={notes} onChangeText={setNotes} multiline maxLength={500} placeholder="Ej.: molde de 24 cm, horno 180 °C" />
        <Button testID="save-recipe" title={recipe ? 'Guardar' : 'Crear y cargar ingredientes'} onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
