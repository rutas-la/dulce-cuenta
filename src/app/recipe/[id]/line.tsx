import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, colors, Empty, Field, s } from '../../../components/ui';
import { lineCost } from '../../../domain/costing';
import { formatMoney } from '../../../domain/money';
import { UnitCode } from '../../../domain/types';
import { compatibleUnits, formatQty, parseQuantity, qtyToInput, unitInfo } from '../../../domain/units';
import { useApp } from '../../../state/AppContext';
import { useSubmit } from '../../../components/useSubmit';

/** Unit a recipe usually measures an ingredient in, given how it is bought. */
function defaultRecipeUnit(unit: UnitCode): UnitCode {
  const dim = unitInfo(unit).dim;
  return dim === 'mass' ? (unit === 'lb' || unit === 'oz' ? 'oz' : 'g') : dim === 'volume' ? 'ml' : 'u';
}

export default function LineScreen() {
  const { id, lineId } = useLocalSearchParams<{ id: string; lineId?: string }>();
  const { ingredients, lines, repo, reload, settings, recipes } = useApp();
  const existing = lineId ? lines.find((l) => l.id === lineId) : undefined;
  const [ingredientId, setIngredientId] = useState(existing?.ingredient_id ?? '');
  const [qty, setQty] = useState(existing ? qtyToInput(existing.qty) : '');
  const [unit, setUnit] = useState<UnitCode | null>(existing?.unit ?? null);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmit();
  const ing = ingredients.find((i) => i.id === ingredientId);
  const units = ing ? compatibleUnits(ing.unit, ing.density) : [];
  const effUnit = unit && units.includes(unit) ? unit : ing ? defaultRecipeUnit(ing.unit) : null;
  const n = parseQuantity(qty, effUnit ?? undefined);
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const list = useMemo(() => ingredients.filter((i) => norm(i.name).includes(norm(q.trim()))), [ingredients, q]);
  const preview = ing && n && effUnit ? lineCost({ id: '', recipe_id: '', ingredient_id: ing.id, qty: n, unit: effUnit, position: 0 }, ing) : null;

  if (!recipes.some((r) => r.id === id)) return <Empty title="Receta no encontrada" text="" />;
  if (lineId && !existing) return <Empty title="Este ingrediente ya no está en la receta" text="" />;

  const saveNow = async () => {
    if (!ing || !effUnit) return setError('Elige un ingrediente');
    if (!n) return setError('Escribe la cantidad que usas (ej.: 250)');
    try {
      const input = { ingredient_id: ing.id, qty: n, unit: effUnit };
      if (existing) await repo.updateLine(existing.id, input);
      else await repo.addLine(id, input);
      await reload();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    }
  };

  const remove = () =>
    Alert.alert('Quitar de la receta', `¿Quitar ${ing?.name ?? 'este ingrediente'} de la receta?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          await repo.deleteLine(existing!.id);
          await reload();
          router.back();
        },
      },
    ]);

  const save = () => run(saveNow);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {!ing ? (
          <>
            <Text style={s.label}>¿Qué ingrediente?</Text>
            {ingredients.length ? (
              <TextInput
                testID="line-search"
                value={q}
                onChangeText={setQ}
                placeholder="Buscar"
                placeholderTextColor="#A0A4AE"
                accessibilityLabel="Buscar ingrediente"
                style={[s.input, { marginBottom: 10 }]}
              />
            ) : (
              <Text style={[s.muted, { marginBottom: 10 }]}>Todavía no cargaste ingredientes.</Text>
            )}
            {list.map((i) => (
              <Pressable key={i.id} testID={`pick-${i.id}`} accessibilityRole="button" onPress={() => { setIngredientId(i.id); setError(null); }}>
                <Card style={{ marginBottom: 8, paddingVertical: 12 }}>
                  <Text style={{ color: colors.ink, fontWeight: '600' }}>{i.name}</Text>
                  <Text style={[s.muted, { fontSize: 12 }]}>{formatQty(i.pack_qty, i.unit)} a {formatMoney(i.pack_price, settings.currency)}</Text>
                </Card>
              </Pressable>
            ))}
            <Button testID="new-ingredient-from-line" title="＋ Cargar un ingrediente nuevo" kind="ghost" onPress={() => router.push('/ingredient/new')} />
          </>
        ) : (
          <>
            <Card style={{ marginBottom: 14 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={s.h2}>{ing.name}</Text>
                <Chip label="Cambiar" onPress={() => { setIngredientId(''); setUnit(null); }} />
              </View>
              <Text style={s.muted}>{formatQty(ing.pack_qty, ing.unit)} a {formatMoney(ing.pack_price, settings.currency)}</Text>
            </Card>
            <Field testID="line-qty" label="Cantidad que usa la receta" value={qty} onChangeText={setQty} keyboardType="decimal-pad" autoFocus={!existing} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6, marginBottom: 8 }}>
              {units.map((u) => (
                <Chip key={u} testID={`line-unit-${u}`} label={unitInfo(u).short} active={effUnit === u} onPress={() => setUnit(u)} />
              ))}
            </View>
            {unitInfo(ing.unit).dim !== 'count' && !ing.density ? (
              <Text style={[s.muted, { fontSize: 12, marginBottom: 10 }]}>
                ¿Lo mides en tazas o cucharadas? Indica cuánto pesa una taza en el ingrediente y podrás usarlas.
              </Text>
            ) : null}
            {preview && !preview.problem ? (
              <Text testID="line-preview" style={{ color: colors.ok, fontWeight: '700', marginBottom: 12 }}>
                {formatQty(n!, effUnit!)} cuestan {formatMoney(Math.round(preview.cost), settings.currency)}
              </Text>
            ) : null}
          </>
        )}
        {error ? <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text> : null}
        {ing ? <Button testID="save-line" title="Guardar" onPress={save} loading={busy} /> : null}
        {existing ? <Button testID="delete-line" title="Quitar de la receta" kind="ghost" style={{ marginTop: 8 }} onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
