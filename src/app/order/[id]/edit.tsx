import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { OrderForm } from '../../../components/OrderForm';
import { Empty } from '../../../components/ui';
import { useApp } from '../../../state/AppContext';

export default function EditOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orders } = useApp();
  const o = orders.find((x) => x.id === id);
  if (!o) return <Empty title="Pedido no encontrado" text="Puede que lo hayas borrado." />;
  return <OrderForm key={o.id} order={o} />;
}
