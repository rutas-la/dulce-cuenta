import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { isValidISODate } from '../domain/dates';
import { moneyInput, parseAmountOrZero } from '../domain/money';
import { Order, OrderStatus } from '../domain/types';
import { useApp } from '../state/AppContext';
import { DateField } from './DateField';
import { Button, Chip, Field, s } from './ui';
import { useSubmit } from './useSubmit';

/** Accepts "9", "930", "9:30", "09.30" and returns "09:30", or null if it is not a time. */
export function normalizeTime(t: string): string | null {
  const v = t.trim().replace(/\s*(hs|h)$/i, '');
  if (!v) return '';
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function OrderForm({ order }: { order?: Order }) {
  const { repo, reload, settings, today } = useApp();
  const [customer, setCustomer] = useState(order?.customer ?? '');
  const [phone, setPhone] = useState(order?.phone ?? '');
  const [date, setDate] = useState(order?.due_date ?? today);
  const [time, setTime] = useState(order?.due_time ?? '');
  const [status, setStatus] = useState<OrderStatus>(order?.status ?? 'quote');
  const [fee, setFee] = useState(moneyInput(order?.delivery_fee, settings.currency));
  const [discount, setDiscount] = useState(moneyInput(order?.discount, settings.currency));
  const [notes, setNotes] = useState(order?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useSubmit();

  const saveNow = async () => {
    const e: Record<string, string> = {};
    const tm = normalizeTime(time);
    const f = parseAmountOrZero(fee, settings.currency);
    const d = parseAmountOrZero(discount, settings.currency);
    if (!customer.trim()) e.customer = 'Escribe el nombre del cliente';
    if (!isValidISODate(date)) e.date = 'Elige una fecha válida';
    if (tm === null) e.time = 'Escribe la hora como 15:30 o déjala vacía';
    if (f === null) e.fee = 'Monto no válido';
    if (d === null) e.discount = 'Monto no válido';
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      const input = { customer, phone, due_date: date, due_time: tm || null, delivery_fee: f!, discount: d!, notes };
      if (order) {
        await repo.updateOrder(order.id, input);
        await reload();
        router.back();
      } else {
        const o = await repo.createOrder({ ...input, status });
        await reload();
        router.replace(`/order/${o.id}`);
      }
    } catch (err) {
      Alert.alert('No se pudo guardar', err instanceof Error ? err.message : '');
    }
  };

  const save = () => run(saveNow);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Field testID="order-customer" label="Cliente" value={customer} onChangeText={setCustomer} maxLength={80} error={errors.customer} placeholder="Ej.: Marta (cumple de Sofi)" />
        <Field testID="order-phone" label="WhatsApp (opcional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} />
        <DateField testID="order-date" label="Fecha de entrega" value={date} onChange={setDate} base={today} error={errors.date} />
        <Field testID="order-time" label="Hora (opcional)" value={time} onChangeText={setTime} placeholder="Ej.: 17:30" keyboardType="numbers-and-punctuation" maxLength={8} error={errors.time} />
        {!order ? (
          <>
            <Text style={s.label}>Estado</Text>
            <View style={{ flexDirection: 'row', marginBottom: 12 }}>
              <Chip testID="status-quote" label="Presupuesto" active={status === 'quote'} onPress={() => setStatus('quote')} />
              <Chip testID="status-confirmed" label="Confirmado" active={status === 'confirmed'} onPress={() => setStatus('confirmed')} />
            </View>
          </>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field testID="order-fee" label="Envío (opcional)" value={fee} onChangeText={setFee} keyboardType="decimal-pad" error={errors.fee} />
          </View>
          <View style={{ flex: 1 }}>
            <Field testID="order-discount" label="Descuento (opcional)" value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" error={errors.discount} />
          </View>
        </View>
        <Field testID="order-notes" label="Notas para ti (opcional)" value={notes} onChangeText={setNotes} multiline maxLength={500} placeholder="Ej.: relleno sin nueces, cartel “Feliz cumple Sofi”" hint="No se incluyen en el presupuesto." />
        <Button testID="save-order" title={order ? 'Guardar' : 'Crear y agregar productos'} onPress={save} loading={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
