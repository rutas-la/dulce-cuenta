import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, colors, Empty, s } from '../components/ui';
import { addDays, formatDateHuman } from '../domain/dates';
import { formatMoney } from '../domain/money';
import { ordersInRange, shoppingList } from '../domain/orders';
import { hasFeature } from '../domain/plan';
import { formatQty } from '../domain/units';
import { shareText } from '../services/files';
import { useApp } from '../state/AppContext';

const RANGES = [3, 7, 14, 30];

export default function Shopping() {
  const { orders, items, recipes, lines, ingredients, settings, today, isPro } = useApp();
  const [days, setDays] = useState(7);
  const [withQuotes, setWithQuotes] = useState(false);
  const money = (c: number) => formatMoney(c, settings.currency);
  const selected = useMemo(() => ordersInRange(orders, today, days, withQuotes), [orders, today, days, withQuotes]);
  const list = useMemo(() => shoppingList(selected, items, recipes, lines, ingredients), [selected, items, recipes, lines, ingredients]);

  if (!hasFeature('shopping_list', isPro)) {
    return (
      <View style={{ padding: 20 }}>
        <Empty icon="🛒" title="Lista de compras automática" text="Suma los ingredientes de todos tus pedidos de la semana y te dice cuántos paquetes comprar. Es parte de Pro." />
        <Button testID="shopping-pro" title="Ver Pro" onPress={() => router.replace({ pathname: '/paywall', params: { reason: 'shopping' } })} />
      </View>
    );
  }

  const share = () => {
    const text =
      `Compras para pedidos hasta el ${formatDateHuman(addDays(today, days - 1))}\n\n` +
      list.rows.map((r) => `☐ ${r.ingredient.name}: ${formatQty(r.qty, r.unit)}${r.packs > 1 || r.ingredient.pack_qty !== 1 ? ` (${r.packs} × ${formatQty(r.ingredient.pack_qty, r.unit)})` : ''}`).join('\n');
    shareText(`compras-${today}.txt`, text, 'text/plain').catch(() => undefined);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Text style={s.label}>Pedidos confirmados de los próximos…</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {RANGES.map((d) => (
          <Chip key={d} testID={`range-${d}`} label={`${d} días`} active={days === d} onPress={() => setDays(d)} />
        ))}
      </View>
      <Chip testID="with-quotes" label={withQuotes ? '✓ Incluir presupuestos' : 'Incluir presupuestos'} active={withQuotes} onPress={() => setWithQuotes((v) => !v)} />
      <Text style={[s.muted, { marginVertical: 8 }]}>
        {list.orders === 1 ? '1 pedido' : `${list.orders} pedidos`} hasta el {formatDateHuman(addDays(today, days - 1))} (incluye los atrasados)
      </Text>
      {list.rows.length ? (
        <>
          {list.rows.map((r) => (
            <Card key={r.ingredient.id} style={{ marginBottom: 8, paddingVertical: 12 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={{ color: colors.ink, fontWeight: '700', flex: 1 }}>{r.ingredient.name}</Text>
                <Text testID={`need-${r.ingredient.id}`} style={{ color: colors.ink, fontWeight: '700' }}>{formatQty(r.qty, r.unit)}</Text>
              </View>
              <Text style={s.muted}>
                {r.packs === 1 ? '1 paquete' : `${r.packs} paquetes`} de {formatQty(r.ingredient.pack_qty, r.unit)} · {money(r.buyCost)}
              </Text>
            </Card>
          ))}
          <Card style={{ marginTop: 6 }}>
            <Text style={{ color: colors.ink }}>Si compras paquetes enteros: <Text style={{ fontWeight: '800' }}>{money(list.buyCost)}</Text></Text>
            <Text style={[s.muted, { marginTop: 4 }]}>Lo que usan los pedidos: {money(list.usedCost)}</Text>
          </Card>
          <Button testID="share-list" title="Compartir lista" kind="secondary" style={{ marginTop: 12 }} onPress={share} />
        </>
      ) : (
        <Empty icon="🛒" title="Nada para comprar" text="No hay pedidos confirmados con recetas en estas fechas." />
      )}
      {list.skipped.length ? (
        <Text style={[s.muted, { marginTop: 12, fontSize: 13 }]}>No incluidos (sin receta o con unidades a revisar): {list.skipped.join(', ')}</Text>
      ) : null}
      <Text style={[s.muted, { marginTop: 12, fontSize: 12 }]}>No descuenta lo que ya tienes en la alacena.</Text>
    </ScrollView>
  );
}
