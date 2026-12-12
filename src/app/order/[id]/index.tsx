import { router, Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, colors, Empty, s } from '../../../components/ui';
import { addDays, formatDateHuman } from '../../../domain/dates';
import { quoteHtml } from '../../../domain/exporters';
import { formatMoney } from '../../../domain/money';
import { itemTotal, orderTotals, STATUS_LABELS, suggestedDeposit } from '../../../domain/orders';
import { hasFeature } from '../../../domain/plan';
import { OrderStatus } from '../../../domain/types';
import { formatQty } from '../../../domain/units';
import { sharePdf } from '../../../services/files';
import { useSubmit } from '../../../components/useSubmit';
import { useApp } from '../../../state/AppContext';

function Row({ label, value, strong, color, testID }: { label: string; value: string; strong?: boolean; color?: string; testID?: string }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', marginVertical: 3 }]}>
      <Text style={{ color: strong ? colors.ink : colors.muted, fontWeight: strong ? '800' : '400' }}>{label}</Text>
      <Text testID={testID} style={{ color: color ?? colors.ink, fontWeight: strong ? '800' : '600' }}>{value}</Text>
    </View>
  );
}

const STATUSES: OrderStatus[] = ['quote', 'confirmed', 'delivered', 'cancelled'];

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orders, items: allItems, settings, repo, reload, isPro, today, costs } = useApp();
  const { run } = useSubmit();
  const order = orders.find((o) => o.id === id);
  if (!order) return <Empty title="Pedido no encontrado" text="Puede que lo hayas borrado." />;
  const items = allItems.filter((i) => i.order_id === order.id).sort((a, b) => a.position - b.position);
  const t = orderTotals(order, items);
  const money = (v: number) => formatMoney(v, settings.currency);
  const deposit = suggestedDeposit(t.total, settings.depositPct, settings.roundTo);

  const guarded = (job: () => Promise<void>) =>
    run(async () => {
      try {
        await job();
      } catch (e) {
        Alert.alert('No se pudo completar', e instanceof Error ? e.message : '');
      }
    });

  const setStatus = (st: OrderStatus) =>
    guarded(async () => {
      await repo.setStatus(order.id, st);
      await reload();
    });

  const pdf = async () => {
    if (!hasFeature('pdf_quote', isPro)) return router.push({ pathname: '/paywall', params: { reason: 'pdf' } });
    try {
      await sharePdf(
        quoteHtml(order, items, { businessName: settings.businessName, currency: settings.currency, depositPct: settings.depositPct, roundTo: settings.roundTo, today }),
        `Presupuesto ${order.customer}`,
      );
    } catch (e) {
      Alert.alert('No se pudo crear el PDF', e instanceof Error ? e.message : '');
    }
  };

  const repeat = () =>
    guarded(async () => {
      const copy = await repo.duplicateOrder(order.id, addDays(today, 7), (rid) => {
        const c = costs.get(rid);
        return c ? { unit_price: c.pricePerUnit, unit_cost: c.perUnit } : null;
      });
      await reload();
      router.replace(`/order/${copy.id}`);
    });

  const remove = () =>
    Alert.alert('Borrar pedido', `¿Borrar el pedido de ${order.customer}? Si solo no se hizo, mejor márcalo como cancelado.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          await repo.deleteOrder(order.id);
          await reload();
          router.back();
        },
      },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: order.customer }} />
      <Text style={[s.muted, { marginBottom: 8 }]}>
        Entrega: <Text style={{ color: colors.ink, fontWeight: '700' }}>{formatDateHuman(order.due_date)}{order.due_time ? ` · ${order.due_time}` : ''}</Text>
        {order.phone ? `  ·  📱 ${order.phone}` : ''}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
        {STATUSES.map((st) => (
          <Chip key={st} testID={`set-${st}`} label={STATUS_LABELS[st]} active={order.status === st} onPress={() => setStatus(st)} />
        ))}
      </View>

      <Text style={[s.h2, { marginTop: 8, marginBottom: 8 }]}>Productos</Text>
      {items.map((it) => (
        <Pressable key={it.id} testID={`item-${it.id}`} accessibilityRole="button" onPress={() => router.push({ pathname: '/order/[id]/item', params: { id: order.id, itemId: it.id } })}>
          <Card style={{ marginBottom: 8, paddingVertical: 12 }}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ color: colors.ink, fontWeight: '600', flex: 1 }} numberOfLines={2}>{formatQty(it.qty)} × {it.description}</Text>
              <Text style={{ color: colors.ink, fontWeight: '700' }}>{money(itemTotal(it))}</Text>
            </View>
            <Text style={[s.muted, { fontSize: 12 }]}>{money(it.unit_price)} c/u{it.recipe_id ? '' : ' · sin receta'}</Text>
          </Card>
        </Pressable>
      ))}
      {!items.length ? <Text style={[s.muted, { marginBottom: 8 }]}>Agrega lo que te encargaron: elige una receta y la cantidad.</Text> : null}
      <Button testID="add-item" title="＋ Agregar producto" kind="secondary" onPress={() => router.push({ pathname: '/order/[id]/item', params: { id: order.id } })} />

      <Card style={{ marginTop: 16 }}>
        <Row label="Productos" value={money(t.items)} />
        {order.discount ? <Row label="Descuento" value={`−${money(Math.min(order.discount, t.items))}`} /> : null}
        {order.delivery_fee ? <Row label="Envío" value={money(order.delivery_fee)} /> : null}
        <Row label="Total" value={money(t.total)} strong testID="order-total" />
        <Row label="Cobrado" value={money(order.paid)} testID="order-paid" />
        <Row
          label={t.balance < 0 ? 'Cobraste de más' : 'Saldo'}
          value={money(Math.abs(t.balance))}
          strong
          color={t.balance > 0 ? colors.danger : colors.ok}
          testID="order-balance"
        />
        {order.status === 'quote' && deposit > order.paid ? (
          <Text style={[s.muted, { marginTop: 6 }]}>Seña sugerida ({settings.depositPct}%): {money(deposit)}</Text>
        ) : null}
        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 8 }} />
        <Row label="Costo de producción" value={money(t.cost)} />
        <Row label="Tu ganancia" value={money(t.profit)} color={t.profit < 0 ? colors.danger : colors.ok} testID="order-profit" />
      </Card>

      <Button testID="open-message" title="Enviar por WhatsApp" kind="whatsapp" style={{ marginTop: 16 }} onPress={() => router.push(`/order/${order.id}/message`)} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <Button testID="add-payment" title="Registrar pago" kind="secondary" style={{ flex: 1 }} onPress={() => router.push(`/order/${order.id}/payment`)} />
        <Button testID="quote-pdf" title={`PDF${isPro ? '' : ' ⭐'}`} kind="secondary" style={{ flex: 1 }} onPress={pdf} />
      </View>
      {order.notes ? <Text style={[s.muted, { marginTop: 14 }]}>📝 {order.notes}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
        <Button testID="edit-order" title="Editar" kind="ghost" style={{ flex: 1 }} onPress={() => router.push(`/order/${order.id}/edit`)} />
        <Button testID="repeat-order" title="Repetir" kind="ghost" style={{ flex: 1 }} onPress={repeat} />
        <Button testID="delete-order" title="Borrar" kind="ghost" style={{ flex: 1 }} onPress={remove} />
      </View>
    </ScrollView>
  );
}
