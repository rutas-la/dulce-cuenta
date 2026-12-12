import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Chip, colors, Empty, Field, s } from '../../../components/ui';
import { centsToInput, formatMoney, parseAmount, parseAmountOrZero } from '../../../domain/money';
import { orderTotals, suggestedDeposit } from '../../../domain/orders';
import { useApp } from '../../../state/AppContext';
import { useSubmit } from '../../../components/useSubmit';

export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orders, items, settings, repo, reload } = useApp();
  const [amount, setAmount] = useState('');
  const [fix, setFix] = useState(false);
  const [confirm, setConfirm] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmit();
  const order = orders.find((o) => o.id === id);
  if (!order) return <Empty title="Pedido no encontrado" text="" />;
  const t = orderTotals(order, items.filter((i) => i.order_id === order.id));
  const money = (c: number) => formatMoney(c, settings.currency);
  const deposit = Math.max(0, suggestedDeposit(t.total, settings.depositPct, settings.roundTo) - order.paid);

  const saveNow = async () => {
    const v = fix ? parseAmountOrZero(amount, settings.currency) : parseAmount(amount, settings.currency);
    if (v === null) return setError('Escribe un monto válido');
    try {
      if (fix) await repo.setPaid(order.id, v);
      else await repo.addPayment(order.id, v);
      if (!fix && confirm && order.status === 'quote') await repo.setStatus(order.id, 'confirmed');
      await reload();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar');
    }
  };

  const save = () => run(saveNow);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={[s.muted, { marginBottom: 12 }]}>
          Total {money(t.total)} · cobrado {money(order.paid)} · saldo {money(Math.max(0, t.balance))}
        </Text>
        <View style={{ flexDirection: 'row', marginBottom: 8 }}>
          <Chip testID="mode-add" label="Sumar un pago" active={!fix} onPress={() => setFix(false)} />
          <Chip testID="mode-fix" label="Corregir lo cobrado" active={fix} onPress={() => { setFix(true); setAmount(centsToInput(order.paid, settings.currency)); }} />
        </View>
        <Field testID="payment-amount" label={fix ? 'Total cobrado hasta hoy' : 'Monto que te pagaron'} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={error} autoFocus />
        {!fix ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -6, marginBottom: 10 }}>
            {deposit > 0 && deposit < t.balance ? (
              <Chip testID="quick-deposit" label={`Seña ${money(deposit)}`} onPress={() => setAmount(centsToInput(deposit, settings.currency))} />
            ) : null}
            {t.balance > 0 ? <Chip testID="quick-balance" label={`Todo el saldo ${money(t.balance)}`} onPress={() => setAmount(centsToInput(t.balance, settings.currency))} /> : null}
          </View>
        ) : null}
        {!fix && order.status === 'quote' ? (
          <Chip testID="confirm-toggle" label={confirm ? '✓ Marcar el pedido como confirmado' : 'Marcar el pedido como confirmado'} active={confirm} onPress={() => setConfirm((c) => !c)} />
        ) : null}
        <Text style={{ color: colors.muted, fontSize: 12, marginVertical: 8 }}>La app no cobra ni mueve dinero: solo anota lo que te pagaron.</Text>
        <Button testID="save-payment" title="Guardar" onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
