import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { HEALTH } from '../../../components/tabs/RecipesTab';
import { Badge, Button, Card, colors, Empty, s } from '../../../components/ui';
import { formatMoney } from '../../../domain/money';
import { canAddRecipe } from '../../../domain/plan';
import { formatQty, parseQuantity, singular } from '../../../domain/units';
import { useSubmit } from '../../../components/useSubmit';
import { useApp } from '../../../state/AppContext';

function Row({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', marginVertical: 3 }]}>
      <Text style={{ color: strong ? colors.ink : colors.muted, fontWeight: strong ? '800' : '400', flex: 1 }}>{label}</Text>
      <Text testID={testID} style={{ color: colors.ink, fontWeight: strong ? '800' : '600' }}>{value}</Text>
    </View>
  );
}

export default function RecipeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { recipes, costs, settings, repo, reload, isPro, ingredients } = useApp();
  const [scaleTo, setScaleTo] = useState('');
  const { run } = useSubmit();
  const recipe = recipes.find((r) => r.id === id);
  const c = recipe ? costs.get(recipe.id) : undefined;
  if (!recipe || !c) return <Empty title="Receta no encontrada" text="Puede que la hayas borrado." />;
  const money = (v: number) => formatMoney(v, settings.currency);
  const h = HEALTH[c.health];
  const per = recipe.yield_unit;
  const scaleN = parseQuantity(scaleTo, 'u');
  const factor = scaleN ? scaleN / recipe.yield_qty : 1;

  const guarded = (job: () => Promise<void>) =>
    run(async () => {
      try {
        await job();
      } catch (e) {
        Alert.alert('No se pudo completar', e instanceof Error ? e.message : '');
      }
    });

  const useSuggested = () =>
    guarded(async () => {
      await repo.setSalePrice(recipe.id, c.suggestedPerUnit);
      await reload();
    });

  const duplicate = () =>
    guarded(async () => {
      // count in the database, not the list on screen, so a double tap cannot pass the free limit
      if (!canAddRecipe(await repo.countRecipes(), isPro)) return void router.push({ pathname: '/paywall', params: { reason: 'recipes' } });
      const copy = await repo.duplicateRecipe(recipe.id);
      await reload();
      router.replace(`/recipe/${copy.id}`);
    });

  const remove = () =>
    Alert.alert('Borrar receta', `¿Borrar “${recipe.name}”? Los pedidos que la usaron conservan su precio y costo.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          await repo.deleteRecipe(recipe.id);
          await reload();
          router.back();
        },
      },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: recipe.name }} />
      <Card style={{ marginBottom: 12 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.muted}>Precio por {singular(per)}</Text>
          <Badge text={h.text} tone={h.tone} />
        </View>
        <Text testID="price-per-unit" style={{ fontSize: 30, fontWeight: '800', color: colors.ink, marginTop: 4 }}>{money(c.pricePerUnit)}</Text>
        <Text style={[s.muted, { marginTop: 2 }]}>
          Costo {money(c.perUnit)} · Ganas {money(c.profitPerUnit)}
          {c.marginOnPrice !== null ? ` (${Math.round(c.marginOnPrice * 100)}% del precio)` : ''}
        </Text>
        {recipe.sale_price !== null ? (
          <Text testID="suggested" style={{ marginTop: 6, color: c.health === 'ok' ? colors.muted : colors.warn, fontWeight: c.health === 'ok' ? '400' : '700' }}>
            Precio sugerido con {recipe.margin_pct}% de ganancia: {money(c.suggestedPerUnit)}
          </Text>
        ) : (
          <Text style={[s.muted, { marginTop: 6 }]}>Sugerido con {recipe.margin_pct}% de ganancia sobre el costo.</Text>
        )}
        {recipe.sale_price !== c.suggestedPerUnit ? (
          <Button testID="use-suggested" title={`Usar ${money(c.suggestedPerUnit)} como mi precio`} kind="secondary" style={{ marginTop: 10 }} onPress={useSuggested} />
        ) : null}
        <Text style={[s.muted, { marginTop: 8, fontSize: 13 }]}>
          Toda la receta ({formatQty(recipe.yield_qty)} {recipe.yield_qty === 1 ? singular(per) : per}): costo {money(c.total)} · venta {money(Math.round(c.pricePerUnit * recipe.yield_qty))}
        </Text>
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <Text style={[s.h2, { marginBottom: 6 }]}>De dónde sale el costo</Text>
        <Row label="Ingredientes" value={money(c.ingredients)} testID="cost-ingredients" />
        <Row label="Empaque y decoración" value={money(c.packaging)} />
        <Row label={`Imprevistos y merma (${recipe.overhead_pct}%)`} value={money(c.overhead)} />
        <Row label={`Tu trabajo (${recipe.labor_min} min)`} value={money(c.labor)} />
        <Row label={`Horno (${recipe.oven_min} min)`} value={money(c.oven)} />
        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 6 }} />
        <Row label="Costo total de la receta" value={money(c.total)} strong testID="cost-total" />
        {(!settings.hourlyRate && recipe.labor_min) || (!settings.ovenRate && recipe.oven_min) ? (
          <Pressable onPress={() => router.push('/settings')}>
            <Text style={{ color: colors.warn, marginTop: 6 }}>Tu trabajo u horno suman {money(0)}: configura tu valor hora y el gasto del horno en Ajustes ›</Text>
          </Pressable>
        ) : null}
      </Card>

      <View style={[s.row, { justifyContent: 'space-between', marginBottom: 8, marginTop: 4 }]}>
        <Text style={s.h2}>Ingredientes</Text>
        <Text style={s.muted}>{c.lines.length}</Text>
      </View>
      {c.lines.length === 0 ? (
        <Text style={[s.muted, { marginBottom: 10 }]}>
          {ingredients.length ? 'Agrega lo que lleva la receta, con la cantidad que usas.' : 'Primero carga tus ingredientes en la pestaña Insumos (o desde aquí).'}
        </Text>
      ) : null}
      {c.lines.map((lc) => (
        <Pressable
          key={lc.line.id}
          testID={`line-${lc.line.id}`}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/recipe/[id]/line', params: { id: recipe.id, lineId: lc.line.id } })}
        >
          <Card style={{ marginBottom: 8, paddingVertical: 12, borderColor: lc.problem ? colors.danger : colors.line }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: colors.ink, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                {lc.ingredient?.name ?? 'Ingrediente borrado'}
              </Text>
              <Text style={{ color: colors.ink }}>{lc.problem ? '—' : money(Math.round(lc.cost * factor))}</Text>
            </View>
            <Text style={s.muted}>
              {formatQty(lc.line.qty * factor, lc.line.unit)}
              {lc.problem === 'incompatible_units' ? ` · no se puede convertir a ${lc.ingredient?.unit}: corrígelo` : ''}
            </Text>
          </Card>
        </Pressable>
      ))}
      <Button
        testID="add-line"
        title="＋ Agregar ingrediente"
        kind="secondary"
        style={{ marginTop: 4 }}
        onPress={() => router.push({ pathname: '/recipe/[id]/line', params: { id: recipe.id } })}
      />

      {c.lines.length ? (
        <Card style={{ marginTop: 16 }}>
          <Text style={[s.h2, { marginBottom: 6 }]}>¿Necesitas otra cantidad?</Text>
          <View style={[s.row, { gap: 8 }]}>
            <TextInput
              testID="scale-to"
              value={scaleTo}
              onChangeText={setScaleTo}
              placeholder={formatQty(recipe.yield_qty)}
              keyboardType="decimal-pad"
              accessibilityLabel="Cantidad a preparar"
              style={[s.input, { flex: 1 }]}
            />
            <Text style={s.muted}>{per}</Text>
          </View>
          <Text style={[s.muted, { marginTop: 6, fontSize: 13 }]}>
            {scaleN ? `Las cantidades de arriba ya están multiplicadas × ${formatQty(factor)}. Costo: ${money(Math.round(c.total * factor))}.` : 'Escribe cuántas quieres hacer y la lista de ingredientes se ajusta.'}
          </Text>
        </Card>
      ) : null}

      {recipe.notes ? <Text style={[s.muted, { marginTop: 16 }]}>📝 {recipe.notes}</Text> : null}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
        <Button testID="edit-recipe" title="Editar" kind="secondary" style={{ flex: 1 }} onPress={() => router.push(`/recipe/${recipe.id}/edit`)} />
        <Button testID="duplicate-recipe" title="Duplicar" kind="secondary" style={{ flex: 1 }} onPress={duplicate} />
      </View>
      <Button testID="delete-recipe" title="Borrar receta" kind="ghost" style={{ marginTop: 8 }} onPress={remove} />
    </ScrollView>
  );
}
