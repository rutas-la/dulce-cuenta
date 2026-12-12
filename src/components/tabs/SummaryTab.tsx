import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { addMonths } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { monthOf, summarizeMonth } from '../../domain/orders';
import { hasFeature } from '../../domain/plan';
import { formatQty } from '../../domain/units';
import { useApp } from '../../state/AppContext';
import { Button, Card, colors, s } from '../ui';

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const txt = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

export function SummaryTab() {
  const { orders, items, settings, today, isPro } = useApp();
  const current = monthOf(today);
  const [month, setMonth] = useState(current);
  const money = (c: number) => formatMoney(c, settings.currency);
  const sum = useMemo(() => summarizeMonth(month, orders, items), [month, orders, items]);
  const go = (delta: number) => {
    const next = monthOf(addMonths(`${month}-01`, delta));
    if (next < current && !hasFeature('month_history', isPro)) return router.push({ pathname: '/paywall', params: { reason: 'history' } });
    setMonth(next);
  };
  const margin = sum.sales > 0 ? Math.round((sum.profit / sum.sales) * 100) : null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <View style={[s.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
        <Pressable testID="prev-month" accessibilityRole="button" accessibilityLabel="Mes anterior" onPress={() => go(-1)} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.primary }}>‹</Text>
        </Pressable>
        <Text testID="month-label" style={s.h2}>{monthLabel(month)}</Text>
        <Pressable testID="next-month" accessibilityRole="button" accessibilityLabel="Mes siguiente" onPress={() => go(1)} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.primary }}>›</Text>
        </Pressable>
      </View>
      <Card style={{ marginBottom: 10, backgroundColor: colors.okBg, borderColor: colors.okBg }}>
        <Text style={s.muted}>Ganancia de pedidos entregados</Text>
        <Text testID="month-profit" style={{ fontSize: 30, fontWeight: '800', color: sum.profit < 0 ? colors.danger : colors.ok, marginTop: 4 }}>{money(sum.profit)}</Text>
        <Text style={[s.muted, { marginTop: 2 }]}>
          {sum.delivered === 1 ? '1 pedido' : `${sum.delivered} pedidos`}{margin !== null ? ` · ${margin}% de lo vendido` : ''}
        </Text>
      </Card>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
        <Card style={{ flex: 1 }}>
          <Text style={s.muted}>Vendido</Text>
          <Text testID="month-sales" style={{ fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>{money(sum.sales)}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={s.muted}>Costos</Text>
          <Text testID="month-cost" style={{ fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>{money(sum.cost)}</Text>
        </Card>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
        <Card style={{ flex: 1 }}>
          <Text style={s.muted}>Falta cobrar</Text>
          <Text testID="month-collect" style={{ fontSize: 18, fontWeight: '800', color: sum.toCollect ? colors.danger : colors.ink, marginTop: 4 }}>{money(sum.toCollect)}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={s.muted}>Por entregar</Text>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 4 }}>{sum.pending} · {money(sum.pendingTotal)}</Text>
        </Card>
      </View>
      {sum.delivery ? <Text style={[s.muted, { marginBottom: 10 }]}>Envíos cobrados: {money(sum.delivery)} (no se cuentan como ganancia)</Text> : null}
      {sum.top.length ? (
        <Card style={{ marginBottom: 14 }}>
          <Text style={[s.h2, { marginBottom: 8 }]}>Lo que más te dejó</Text>
          {sum.top.map((t) => (
            <View key={t.name} style={[s.row, { justifyContent: 'space-between', marginVertical: 3 }]}>
              <Text style={{ color: colors.ink, flex: 1 }} numberOfLines={1}>{t.name} × {formatQty(t.qty)}</Text>
              <Text style={{ color: colors.ok, fontWeight: '700' }}>{money(t.profit)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Button testID="open-shopping" title={`🛒 Lista de compras${isPro ? '' : ' ⭐'}`} kind="secondary" onPress={() => router.push('/shopping')} />
      <Text style={[s.muted, { fontSize: 12, marginTop: 14 }]}>
        La ganancia es lo cobrado por los productos (menos descuentos) menos su costo: ingredientes, empaque, imprevistos, gas o luz y tu trabajo según tu valor hora.
      </Text>
    </ScrollView>
  );
}
