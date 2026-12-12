import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { pricePerUnit, referenceUnit } from '../../domain/costing';
import { formatMoney } from '../../domain/money';
import { formatQty, unitInfo } from '../../domain/units';
import { useApp } from '../../state/AppContext';
import { Fab } from '../Fab';
import { Badge, Card, colors, Empty, s } from '../ui';

export function IngredientsTab() {
  const { ingredients, lines, settings } = useApp();
  const [q, setQ] = useState('');
  const money = (c: number) => formatMoney(c, settings.currency);
  const usage = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of lines) m.set(l.ingredient_id, (m.get(l.ingredient_id) ?? new Set()).add(l.recipe_id));
    return m;
  }, [lines]);
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const list = useMemo(() => ingredients.filter((i) => norm(i.name).includes(norm(q.trim()))), [ingredients, q]);

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={list}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        ListHeaderComponent={
          ingredients.length ? (
            <View>
              <TextInput
                testID="search-ingredient"
                value={q}
                onChangeText={setQ}
                placeholder="Buscar ingrediente"
                placeholderTextColor="#A0A4AE"
                accessibilityLabel="Buscar ingrediente"
                style={[s.input, { marginBottom: 8 }]}
              />
              <Text style={[s.muted, { marginBottom: 10, fontSize: 13 }]}>
                Cuando cambie un precio, actualízalo aquí: todas tus recetas se recalculan solas.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const ref = referenceUnit(item.unit);
          const p = pricePerUnit(item, ref);
          const used = usage.get(item.id)?.size ?? 0;
          return (
            <Pressable testID={`ingredient-${item.id}`} accessibilityRole="button" onPress={() => router.push(`/ingredient/${item.id}`)}>
              <Card style={{ marginBottom: 10 }}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={[s.h2, { flex: 1 }]} numberOfLines={1}>{item.name}</Text>
                  {item.kind === 'packaging' ? <Badge text="Empaque" tone="muted" /> : null}
                </View>
                <Text style={[s.muted, { marginTop: 4 }]}>
                  {formatQty(item.pack_qty, item.unit)} a {money(item.pack_price)}
                  {p !== null && !(item.pack_qty === 1 && ref === item.unit) ? ` · ${money(Math.round(p))} el ${unitInfo(ref).short}` : ''}
                </Text>
                <Text style={[s.muted, { fontSize: 12, marginTop: 2 }]}>{used ? (used === 1 ? 'En 1 receta' : `En ${used} recetas`) : 'Sin usar todavía'}</Text>
              </Card>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          ingredients.length ? (
            <Text style={[s.muted, { textAlign: 'center', marginTop: 20 }]}>Nada coincide con “{q}”.</Text>
          ) : (
            <Empty
              icon="🧺"
              title="Carga tus ingredientes"
              text="Anota cada ingrediente y empaque con el precio al que lo compras (ej.: harina, 1 kg, $1.200). Se cargan una sola vez."
            />
          )
        }
      />
      <Fab testID="add-ingredient" title="＋ Nuevo ingrediente" onPress={() => router.push('/ingredient/new')} />
    </View>
  );
}
