import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { daysBetween, formatDateHuman, isValidISODate } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { GROUP_LABELS, groupOrders, orderTotals, STATUS_LABELS } from '../../domain/orders';
import { Order, OrderItem } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { Fab } from '../Fab';
import { Badge, Card, Chip, colors, Empty, s } from '../ui';

const DONE_PAGE = 20;

export function OrdersTab() {
  const { orders, items, settings, today, recipes } = useApp();
  const needsBackup =
    (orders.length > 0 || recipes.length > 0) && (!isValidISODate(settings.lastBackupAt) || daysBetween(settings.lastBackupAt, today) >= 14);
  const [doneShown, setDoneShown] = useState(DONE_PAGE);
  const money = (c: number) => formatMoney(c, settings.currency);
  const byOrder = useMemo(() => {
    const m = new Map<string, OrderItem[]>();
    for (const it of items) m.set(it.order_id, [...(m.get(it.order_id) ?? []), it]);
    return m;
  }, [items]);
  const groups = useMemo(() => groupOrders(orders, today), [orders, today]);
  const week = useMemo(() => {
    let count = 0;
    let toCollect = 0;
    for (const g of groups) {
      if (!['late', 'today', 'tomorrow', 'week'].includes(g.group)) continue;
      for (const o of g.orders) {
        count++;
        toCollect += Math.max(0, orderTotals(o, byOrder.get(o.id) ?? []).balance);
      }
    }
    return { count, toCollect };
  }, [groups, byOrder]);

  const sections = groups.map((g) => ({
    key: g.group,
    title: GROUP_LABELS[g.group],
    data: g.group === 'done' ? g.orders.slice(0, doneShown) : g.orders,
    more: g.group === 'done' ? Math.max(0, g.orders.length - doneShown) : 0,
  }));

  return (
    <View style={{ flex: 1 }}>
      <SectionList
        sections={sections}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          orders.length || needsBackup ? (
            <View>
            {needsBackup ? (
              <Pressable testID="backup-reminder" accessibilityRole="button" onPress={() => router.push('/settings')}>
                <Card style={{ marginBottom: 10, backgroundColor: colors.warnBg, borderColor: colors.warnBg }}>
                  <Text style={{ color: colors.warn, fontWeight: '700' }}>
                    💾 {settings.lastBackupAt ? `Hace ${daysBetween(settings.lastBackupAt, today)} días que no guardas un respaldo.` : 'Todavía no guardaste un respaldo.'} Tus datos están solo en este teléfono: guárdalo en Drive o mándatelo por WhatsApp. ›
                  </Text>
                </Card>
              </Pressable>
            ) : null}
            {orders.length ? (
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 4 }}>
              <Card style={{ flex: 1 }}>
                <Text style={s.muted}>Para entregar esta semana</Text>
                <Text testID="week-count" style={{ fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 4 }}>{week.count}</Text>
              </Card>
              <Card style={{ flex: 1 }}>
                <Text style={s.muted}>Falta cobrar</Text>
                <Text testID="week-collect" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 4 }}>
                  {money(week.toCollect)}
                </Text>
              </Card>
            </View>
            ) : null}
            </View>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <Text style={[s.h2, { marginTop: 18, marginBottom: 8, color: section.key === 'late' ? colors.danger : colors.ink }]}>
            {section.title} · {section.key === 'done' ? orders.filter((o) => o.status === 'delivered' || o.status === 'cancelled').length : section.data.length}
          </Text>
        )}
        renderSectionFooter={({ section }) =>
          section.more ? <Chip label={`Ver ${Math.min(DONE_PAGE, section.more)} más`} onPress={() => setDoneShown((n) => n + DONE_PAGE)} /> : null
        }
        renderItem={({ item }) => <OrderRow order={item} items={byOrder.get(item.id) ?? []} money={money} />}
        ListEmptyComponent={
          <Empty
            icon="📅"
            title="Todavía no hay pedidos"
            text="Anota cada encargo con su fecha de entrega, la seña y el saldo. Envía el presupuesto por WhatsApp en un toque."
          />
        }
      />
      <Fab testID="add-order" title="＋ Nuevo pedido" onPress={() => router.push('/order/new')} />
    </View>
  );
}

function OrderRow({ order, items, money }: { order: Order; items: OrderItem[]; money: (c: number) => string }) {
  const t = orderTotals(order, items);
  const summary = items.map((i) => i.description).join(', ');
  const badge =
    order.status === 'cancelled'
      ? <Badge text="Cancelado" tone="muted" />
      : order.status === 'quote'
        ? <Badge text="Presupuesto" tone="warn" />
        : t.balance > 0
          ? <Badge text={order.paid > 0 ? `Seña ${money(order.paid)}` : 'Sin seña'} tone={order.paid > 0 ? 'ok' : 'danger'} />
          : <Badge text="Pagado" tone="ok" />;
  return (
    <Pressable testID={`order-${order.id}`} accessibilityRole="button" onPress={() => router.push(`/order/${order.id}`)}>
      <Card style={{ marginBottom: 10, opacity: order.status === 'cancelled' ? 0.6 : 1 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.h2, { flex: 1 }]} numberOfLines={1}>{order.customer}</Text>
          <Text style={{ fontWeight: '800', color: colors.ink }}>{money(t.total)}</Text>
        </View>
        <Text style={[s.muted, { marginTop: 2 }]}>
          {formatDateHuman(order.due_date)}{order.due_time ? ` · ${order.due_time}` : ''} · {STATUS_LABELS[order.status]}
        </Text>
        {summary ? <Text style={{ color: colors.ink, marginTop: 4 }} numberOfLines={1}>{summary}</Text> : null}
        <View style={[s.row, { marginTop: 8, gap: 8 }]}>
          {badge}
          {order.status !== 'cancelled' && order.status !== 'quote' && t.balance > 0 ? <Text style={s.muted}>Saldo {money(t.balance)}</Text> : null}
        </View>
      </Card>
    </Pressable>
  );
}
