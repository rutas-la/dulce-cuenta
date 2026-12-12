import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, colors, Empty, Field, s } from '../../../components/ui';
import { formatMoney, moneyInput, parseAmountOrZero } from '../../../domain/money';
import { formatQty, parseQuantity, qtyToInput, singular } from '../../../domain/units';
import { useApp } from '../../../state/AppContext';
import { useSubmit } from '../../../components/useSubmit';

export default function ItemScreen() {
  const { id, itemId } = useLocalSearchParams<{ id: string; itemId?: string }>();
  const { orders, items, recipes, costs, settings, repo, reload } = useApp();
  const existing = itemId ? items.find((i) => i.id === itemId) : undefined;
  const [recipeId, setRecipeId] = useState<string | null>(existing ? existing.recipe_id : null);
  const [freeText, setFreeText] = useState(Boolean(existing && (!existing.recipe_id || !recipes.some((r) => r.id === existing.recipe_id))));
  const [description, setDescription] = useState(existing?.description ?? '');
  const [qty, setQty] = useState(existing ? qtyToInput(existing.qty) : '1');
  const [price, setPrice] = useState(moneyInput(existing?.unit_price, settings.currency));
  const [cost, setCost] = useState(existing && !existing.recipe_id ? moneyInput(existing.unit_cost, settings.currency) : '');
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmit();
  const money = (c: number) => formatMoney(c, settings.currency);
  const order = orders.find((o) => o.id === id);
  if (!order) return <Empty title="Pedido no encontrado" text="" />;
  if (itemId && !existing) return <Empty title="Este producto ya no está en el pedido" text="" />;

  const recipe = recipeId ? recipes.find((r) => r.id === recipeId) : undefined;
  const rc = recipe ? costs.get(recipe.id) : undefined;
  const n = parseQuantity(qty, 'u');
  const p = parseAmountOrZero(price, settings.currency);
  const choosing = !recipe && !freeText;

  const pick = (rid: string) => {
    const r = recipes.find((x) => x.id === rid)!;
    setRecipeId(rid);
    setDescription(r.name);
    setPrice(moneyInput(costs.get(rid)?.pricePerUnit, settings.currency));
    setError(null);
  };

  const saveNow = async () => {
    if (!description.trim()) return setError('Escribe qué lleva el pedido');
    if (!n) return setError('Escribe una cantidad válida');
    if (p === null || !price.trim()) return setError('Escribe el precio por unidad');
    const c = freeText ? parseAmountOrZero(cost, settings.currency) : null;
    if (freeText && c === null) return setError('El costo no es válido');
    // Keep the cost the item had when it was added, unless it now points to another recipe
    const unitCost = freeText ? c! : existing && existing.recipe_id === recipeId ? existing.unit_cost : rc?.perUnit ?? 0;
    try {
      const input = { recipe_id: freeText ? null : recipeId, description, qty: n, unit_price: p, unit_cost: unitCost };
      if (existing) await repo.updateItem(existing.id, input);
      else await repo.addItem(order.id, input);
      await reload();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    }
  };

  const updateCost = async () => {
    if (!existing || !rc) return;
    await repo.updateItem(existing.id, { recipe_id: existing.recipe_id, description: existing.description, qty: existing.qty, unit_price: existing.unit_price, unit_cost: rc.perUnit });
    await reload();
    Alert.alert('Costo actualizado', `Ahora usa el costo de hoy: ${money(rc.perUnit)} por unidad.`);
  };

  const remove = () =>
    Alert.alert('Quitar producto', `¿Quitar ${existing?.description} del pedido?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          await repo.deleteItem(existing!.id);
          await reload();
          router.back();
        },
      },
    ]);

  const save = () => run(saveNow);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {choosing ? (
          <>
            <Text style={s.label}>¿Qué te encargaron?</Text>
            {recipes.map((r) => (
              <Pressable key={r.id} testID={`pick-recipe-${r.id}`} accessibilityRole="button" onPress={() => pick(r.id)}>
                <Card style={{ marginBottom: 8, paddingVertical: 12 }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <Text style={{ color: colors.ink, fontWeight: '600', flex: 1 }}>{r.name}</Text>
                    <Text style={{ color: colors.ink }}>{money(costs.get(r.id)?.pricePerUnit ?? 0)}</Text>
                  </View>
                  <Text style={[s.muted, { fontSize: 12 }]}>por {singular(r.yield_unit)}</Text>
                </Card>
              </Pressable>
            ))}
            {!recipes.length ? <Text style={[s.muted, { marginBottom: 8 }]}>Todavía no tienes recetas. Puedes anotar el producto a mano.</Text> : null}
            <Button testID="free-text" title="Escribir otro producto a mano" kind="ghost" onPress={() => setFreeText(true)} />
          </>
        ) : (
          <>
            {recipe ? (
              <Card style={{ marginBottom: 14 }}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={[s.h2, { flex: 1 }]}>{recipe.name}</Text>
                  <Chip label="Cambiar" onPress={() => setRecipeId(null)} />
                </View>
                <Text style={s.muted}>
                  Costo {money(rc?.perUnit ?? 0)} · precio {money(rc?.pricePerUnit ?? 0)} por {singular(recipe.yield_unit)}
                </Text>
              </Card>
            ) : null}
            <Field testID="item-description" label="Descripción" value={description} onChangeText={setDescription} maxLength={80} placeholder="Ej.: Torta temática 2 kg" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Field testID="item-qty" label="Cantidad" value={qty} onChangeText={setQty} keyboardType="decimal-pad" hint={n ? formatQty(n) : undefined} />
              </View>
              <View style={{ flex: 1 }}>
                <Field testID="item-price" label="Precio por unidad" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
              </View>
            </View>
            {freeText ? (
              <Field testID="item-cost" label="Costo por unidad (opcional)" value={cost} onChangeText={setCost} keyboardType="decimal-pad" hint="Para calcular tu ganancia. Si no lo sabes, déjalo vacío." />
            ) : null}
            {n && p !== null ? (
              <Text testID="item-preview" style={{ color: colors.ok, fontWeight: '700', marginBottom: 12 }}>
                Importe: {money(Math.round(n * p))}
                {rc ? ` · ganancia ${money(Math.round(n * p) - Math.round(n * (existing && existing.recipe_id === recipeId ? existing.unit_cost : rc.perUnit)))}` : ''}
              </Text>
            ) : null}
            {error ? <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text> : null}
            <Button testID="save-item" title="Guardar" onPress={save} loading={busy} />
            {existing && rc && existing.recipe_id === recipeId && existing.unit_cost !== rc.perUnit ? (
              <Button testID="update-cost" title={`Usar el costo de hoy (${money(rc.perUnit)})`} kind="ghost" style={{ marginTop: 8 }} onPress={updateCost} />
            ) : null}
          </>
        )}
        {existing ? <Button testID="delete-item" title="Quitar del pedido" kind="ghost" style={{ marginTop: 8 }} onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
