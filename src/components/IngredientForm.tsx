import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { ValidationError } from '../data/repo';
import { pricePerUnit, referenceUnit } from '../domain/costing';
import { formatMoney, moneyInput, parseAmountOrZero } from '../domain/money';
import { Ingredient, IngredientKind, UnitCode } from '../domain/types';
import { convert, formatQty, parseQuantity, qtyToInput, unitInfo, UNITS } from '../domain/units';
import { useApp } from '../state/AppContext';
import { Button, Chip, colors, Field, s } from './ui';
import { useSubmit } from './useSubmit';

/** Common things a home baker buys, to fill the form in one tap. */
export const COMMON: { name: string; unit: UnitCode; qty: number; kind?: IngredientKind; cup?: number }[] = [
  { name: 'Harina', unit: 'kg', qty: 1, cup: 120 },
  { name: 'Azúcar', unit: 'kg', qty: 1, cup: 200 },
  { name: 'Manteca / mantequilla', unit: 'g', qty: 200 },
  { name: 'Huevos', unit: 'u', qty: 12 },
  { name: 'Leche', unit: 'l', qty: 1 },
  { name: 'Crema de leche', unit: 'ml', qty: 200 },
  { name: 'Dulce de leche / cajeta', unit: 'kg', qty: 1 },
  { name: 'Chocolate', unit: 'kg', qty: 1 },
  { name: 'Cacao amargo', unit: 'g', qty: 200, cup: 100 },
  { name: 'Polvo de hornear', unit: 'g', qty: 100 },
  { name: 'Esencia de vainilla', unit: 'ml', qty: 100 },
  { name: 'Aceite', unit: 'l', qty: 1 },
  { name: 'Queso crema', unit: 'g', qty: 300 },
  { name: 'Caja para torta', unit: 'u', qty: 1, kind: 'packaging' },
  { name: 'Base / bandeja', unit: 'u', qty: 1, kind: 'packaging' },
  { name: 'Pirotines / capacillos', unit: 'u', qty: 100, kind: 'packaging' },
];

export function IngredientForm({ ingredient }: { ingredient?: Ingredient }) {
  const { repo, reload, settings, lines, recipes } = useApp();
  const [name, setName] = useState(ingredient?.name ?? '');
  const [kind, setKind] = useState<IngredientKind>(ingredient?.kind ?? 'ingredient');
  const [unit, setUnit] = useState<UnitCode>(ingredient?.unit ?? 'kg');
  const [qty, setQty] = useState(ingredient ? qtyToInput(ingredient.pack_qty) : '1');
  const [price, setPrice] = useState(moneyInput(ingredient?.pack_price, settings.currency));
  const [cup, setCup] = useState(ingredient?.density ? qtyToInput(Math.round(ingredient.density * 240 * 10) / 10) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useSubmit();
  const money = (c: number) => formatMoney(c, settings.currency);

  const q = parseQuantity(qty, unit);
  const p = parseAmountOrZero(price, settings.currency);
  const cupG = cup.trim() ? parseQuantity(cup) : null;
  const dim = unitInfo(unit).dim;
  const ref = referenceUnit(unit);
  const preview = q && p ? pricePerUnit({ unit, pack_qty: q, pack_price: p, density: null }, ref) : null;

  const saveNow = async () => {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'Escribe el nombre del ingrediente';
    if (!q) e.qty = 'Escribe cuánto trae (ej.: 1 o 500)';
    if (p === null || !price.trim()) e.price = 'Escribe cuánto pagaste';
    if (cup.trim() && !cupG) e.cup = 'Escribe los gramos (ej.: 120) o déjalo vacío';
    setErrors(e);
    if (Object.keys(e).length) return;
    const input = { name, kind, unit, pack_qty: q!, pack_price: p!, density: dim !== 'count' && cupG ? cupG / 240 : null };
    const commit = async () => {
      try {
        if (ingredient) await repo.updateIngredient(ingredient.id, input);
        else await repo.createIngredient(input);
        await reload();
        router.back();
      } catch (err) {
        Alert.alert('No se pudo guardar', err instanceof ValidationError || err instanceof Error ? err.message : '');
      }
    };
    if (ingredient) {
      // Changing weight ↔ volume ↔ units can break the recipes that use it: say which ones
      const broken = lines.filter((l) => l.ingredient_id === ingredient.id && convert(1, l.unit, unit, input.density) === null);
      if (broken.length) {
        const names = [...new Set(broken.map((l) => recipes.find((r) => r.id === l.recipe_id)?.name).filter(Boolean))].join(', ');
        return Alert.alert(
          'Revisa tus recetas',
          `${names} usa(n) este ingrediente en otra unidad. Con el cambio no se podrá calcular su costo hasta que corrijas la cantidad en cada receta.`,
          [{ text: 'Cancelar', style: 'cancel' }, { text: 'Guardar igual', onPress: commit }],
        );
      }
    }
    await commit();
  };

  const remove = async () => {
    if (!ingredient) return;
    const used = await repo.ingredientUsage(ingredient.id);
    Alert.alert(
      'Borrar ingrediente',
      used.length
        ? `Se usa en ${used.map((r) => r.name).join(', ')}. Si lo borras, se quitará de esas recetas y cambiará su costo.`
        : '¿Seguro que quieres borrarlo?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: async () => {
            await repo.deleteIngredient(ingredient.id);
            await reload();
            router.back();
          },
        },
      ],
    );
  };

  const save = () => run(saveNow);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {!ingredient ? (
          <>
            <Text style={s.label}>Comunes (toca para completar)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }} keyboardShouldPersistTaps="handled">
              {COMMON.map((c) => (
                <Chip
                  key={c.name}
                  label={c.name}
                  active={name === c.name}
                  onPress={() => {
                    setName(c.name);
                    setUnit(c.unit);
                    setQty(qtyToInput(c.qty));
                    setKind(c.kind ?? 'ingredient');
                    setCup(c.cup ? String(c.cup) : '');
                  }}
                />
              ))}
            </ScrollView>
          </>
        ) : null}
        <Field testID="ingredient-name" label="Nombre" value={name} onChangeText={setName} maxLength={80} error={errors.name} placeholder="Ej.: Harina 0000" />
        <View style={{ flexDirection: 'row', marginBottom: 8 }}>
          <Chip label="Ingrediente" active={kind === 'ingredient'} onPress={() => setKind('ingredient')} />
          <Chip testID="kind-packaging" label="Empaque o decoración" active={kind === 'packaging'} onPress={() => setKind('packaging')} />
        </View>
        <Text style={s.label}>¿En qué unidad lo compras?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
          {UNITS.filter((u) => !['taza', 'cda', 'cdta'].includes(u.code)).map((u) => (
            <Chip key={u.code} testID={`unit-${u.code}`} label={u.label} active={unit === u.code} onPress={() => setUnit(u.code)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field
              testID="pack-qty"
              label={`Cantidad (${unitInfo(unit).short})`}
              value={qty}
              onChangeText={setQty}
              keyboardType="decimal-pad"
              error={errors.qty}
              hint={q ? `= ${formatQty(q, unit)}` : undefined}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field testID="pack-price" label="Precio que pagaste" value={price} onChangeText={setPrice} keyboardType="decimal-pad" error={errors.price} />
          </View>
        </View>
        {preview !== null ? (
          <Text testID="price-preview" style={{ color: colors.ok, fontWeight: '700', marginBottom: 12 }}>
            Te sale {money(Math.round(preview))} el {unitInfo(ref).short}
          </Text>
        ) : null}
        {dim !== 'count' ? (
          <Field
            testID="cup-grams"
            label="¿Cuánto pesa 1 taza? (opcional, en gramos)"
            value={cup}
            onChangeText={setCup}
            keyboardType="decimal-pad"
            error={errors.cup}
            hint="Solo si en tus recetas lo mides en tazas o cucharadas y lo compras por peso (o al revés). Harina ≈ 120 g, azúcar ≈ 200 g."
          />
        ) : null}
        <Button testID="save-ingredient" title="Guardar" onPress={save} loading={busy} style={{ marginTop: 6 }} />
        {ingredient ? <Button testID="delete-ingredient" title="Borrar ingrediente" kind="ghost" onPress={remove} style={{ marginTop: 8 }} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
