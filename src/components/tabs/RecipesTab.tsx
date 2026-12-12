import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { PriceHealth } from '../../domain/costing';
import { formatMoney } from '../../domain/money';
import { formatQty, singular } from '../../domain/units';
import { canAddRecipe, FREE_RECIPE_LIMIT } from '../../domain/plan';
import { useApp } from '../../state/AppContext';
import { Fab } from '../Fab';
import { Badge, Card, colors, Empty, s } from '../ui';

export const HEALTH: Record<PriceHealth, { text: string; tone: 'danger' | 'ok' | 'warn' | 'muted' }> = {
  loss: { text: 'Pierdes dinero', tone: 'danger' },
  low: { text: 'Ganancia baja', tone: 'warn' },
  ok: { text: 'Precio sano', tone: 'ok' },
  unset: { text: 'Precio sugerido', tone: 'muted' },
  review: { text: 'Costo incompleto', tone: 'danger' },
};

export function RecipesTab() {
  const { recipes, costs, settings, isPro, ingredients } = useApp();
  const money = (c: number) => formatMoney(c, settings.currency);
  const alerts = useMemo(() => recipes.filter((r) => ['loss', 'low', 'review'].includes(costs.get(r.id)?.health ?? '')).length, [recipes, costs]);

  const add = () => {
    if (canAddRecipe(recipes.length, isPro)) router.push('/recipe/new');
    else router.push({ pathname: '/paywall', params: { reason: 'recipes' } });
  };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={recipes}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        ListHeaderComponent={
          <View>
            {alerts ? (
              <Card style={{ marginBottom: 12, backgroundColor: colors.warnBg, borderColor: colors.warnBg }}>
                <Text testID="price-alert" style={{ color: colors.warn, fontWeight: '700' }}>
                  ⚠️ {alerts === 1 ? '1 receta tiene' : `${alerts} recetas tienen`} un precio por debajo de tu ganancia o un costo incompleto. Revísalas.
                </Text>
              </Card>
            ) : null}
            {!isPro && recipes.length ? (
              <Text style={[s.muted, { marginBottom: 10 }]}>
                {recipes.length} de {FREE_RECIPE_LIMIT} recetas del plan gratis
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const c = costs.get(item.id);
          const h = HEALTH[c?.health ?? 'unset'];
          return (
            <Pressable testID={`recipe-${item.id}`} accessibilityRole="button" onPress={() => router.push(`/recipe/${item.id}`)}>
              <Card style={{ marginBottom: 10 }}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={[s.h2, { flex: 1 }]} numberOfLines={1}>{item.name}</Text>
                  <Badge text={h.text} tone={h.tone} />
                </View>
                <Text style={[s.muted, { marginTop: 4 }]}>
                  Rinde {formatQty(item.yield_qty)} {item.yield_qty === 1 ? singular(item.yield_unit) : item.yield_unit} · Costo {money(c?.perUnit ?? 0)} c/u
                </Text>
                <Text style={{ color: colors.ink, fontWeight: '700', marginTop: 4 }}>
                  {item.sale_price !== null ? `Lo vendes a ${money(item.sale_price)}` : `Precio sugerido ${money(c?.suggestedPerUnit ?? 0)}`} c/u
                </Text>
                {c?.problems ? <Text style={{ color: colors.danger, marginTop: 4 }}>{c.problems === 1 ? 'Revisa 1 ingrediente: sus unidades no coinciden' : `Revisa ${c.problems} ingredientes: sus unidades no coinciden`}</Text> : null}
              </Card>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Empty
            icon="🎂"
            title="Arma tu primera receta"
            text={
              ingredients.length
                ? 'Elige los ingredientes y cantidades. La app calcula el costo, la ganancia y el precio de venta.'
                : 'Primero carga tus ingredientes con el precio al que los compras (pestaña Insumos). Después arma la receta.'
            }
          />
        }
      />
      <Fab testID="add-recipe" title="＋ Nueva receta" onPress={add} />
    </View>
  );
}
