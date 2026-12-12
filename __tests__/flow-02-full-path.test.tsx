import { closed, go, onboard, repo, spy, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { Linking } from 'react-native';

test('full path: ingredient → recipe with cost and price → order → deposit → WhatsApp → delivered → profit', async () => {
  await onboard({ hourlyRate: 1200, roundTo: 0 }); // $12/h
  await go('/');

  // 1. ingredients
  await fireEvent.press(await screen.findByTestId('tab-ingredients'));
  expect(await screen.findByText('Carga tus ingredientes')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('add-ingredient'));
  await fireEvent.press(await screen.findByText('Harina'));
  expect(screen.getByTestId('ingredient-name').props.value).toBe('Harina');
  await fireEvent.changeText(screen.getByTestId('pack-price'), '2');
  expect(await screen.findByText('Te sale $2.00 el kg')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('save-ingredient'));
  await closed('save-ingredient');
  await fireEvent.press(await screen.findByTestId('add-ingredient'));
  await fireEvent.press(await screen.findByText('Huevos'));
  await fireEvent.changeText(screen.getByTestId('pack-price'), '3,60');
  await fireEvent.press(screen.getByTestId('save-ingredient'));
  await closed('save-ingredient');
  expect(await repo().listIngredients()).toHaveLength(2);

  // 2. recipe
  await fireEvent.press(await screen.findByTestId('tab-recipes'));
  await fireEvent.press(await screen.findByTestId('add-recipe'));
  await fireEvent.changeText(await screen.findByTestId('recipe-name'), 'Bizcochuelo');
  await fireEvent.changeText(screen.getByTestId('yield-qty'), '8');
  await fireEvent.press(screen.getByTestId('yield-porciones'));
  await fireEvent.changeText(screen.getByTestId('labor-min'), '30');
  await fireEvent.changeText(screen.getByTestId('overhead'), '0');
  await fireEvent.press(screen.getByTestId('save-recipe'));
  await fireEvent.press(await screen.findByTestId('add-line'));
  const [flour, eggs] = await repo().listIngredients().then((l) => [l.find((i) => i.name === 'Harina')!, l.find((i) => i.name === 'Huevos')!]);
  await fireEvent.press(await screen.findByTestId(`pick-${flour.id}`));
  await fireEvent.changeText(screen.getByTestId('line-qty'), '2');
  await fireEvent.press(screen.getByTestId('line-unit-taza')); // Harina chip sets 1 taza = 120 g
  expect(await screen.findByTestId('line-preview')).toHaveTextContent(/2 taza cuestan \$0\.48/);
  await fireEvent.press(screen.getByTestId('save-line'));
  await closed('save-line');
  await fireEvent.press(await screen.findByTestId('add-line'));
  await fireEvent.press(await screen.findByTestId(`pick-${eggs.id}`));
  await fireEvent.changeText(screen.getByTestId('line-qty'), '4');
  await fireEvent.press(screen.getByTestId('save-line'));
  await closed('save-line');
  // ingredients 0.48 + 1.20 = 1.68; labor 30 min of $12 = 6.00; total 7.68 / 8 = 0.96 per portion; +100% = 1.92
  await waitFor(() => expect(screen.getByTestId('cost-total')).toHaveTextContent('$7.68'));
  expect(screen.getByTestId('cost-ingredients')).toHaveTextContent('$1.68');
  expect(screen.getByTestId('price-per-unit')).toHaveTextContent('$1.92');
  await fireEvent.press(screen.getByTestId('use-suggested'));
  await waitFor(async () => expect((await repo().listRecipes())[0].sale_price).toBe(192));

  // flour price goes up: the recipe now earns less than the target and the list warns
  await repo().updateIngredient(flour.id, { ...flour, pack_price: 1000 });
  await fireEvent.press(await screen.findByTestId('edit-recipe'));
  await fireEvent.press(await screen.findByTestId('save-recipe'));
  await closed('save-recipe');
  expect(await screen.findByTestId('suggested')).toHaveTextContent(/Precio sugerido/);

  // 3. order
  const recipe = (await repo().listRecipes())[0];
  await go('/order/new');
  await fireEvent.press(await screen.findByTestId('save-order'));
  expect(await screen.findByText('Escribe el nombre del cliente')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('order-customer'), 'Marta Gómez');
  await fireEvent.changeText(screen.getByTestId('order-phone'), '11 5555-1234');
  await fireEvent.changeText(screen.getByTestId('order-time'), '1730');
  await fireEvent.changeText(screen.getByTestId('order-fee'), '1');
  await fireEvent.press(screen.getByTestId('save-order'));
  await fireEvent.press(await screen.findByTestId('add-item'));
  await fireEvent.press(await screen.findByTestId(`pick-recipe-${recipe.id}`));
  expect(screen.getByTestId('item-price').props.value).toBe('1.92');
  await fireEvent.changeText(screen.getByTestId('item-qty'), '10');
  await fireEvent.press(screen.getByTestId('save-item'));
  await waitFor(() => expect(screen.getByTestId('order-total')).toHaveTextContent('$20.20'));
  const [order] = await repo().listOrders();
  expect(order).toMatchObject({ due_time: '17:30', status: 'quote', delivery_fee: 100 });

  // 4. WhatsApp quote
  const open = spy(jest.spyOn(Linking, 'openURL')).mockResolvedValue(undefined);
  await fireEvent.press(screen.getByTestId('open-message'));
  expect(screen.getByTestId('message-text').props.value).toMatch(/Total: \$20\.20/);
  await fireEvent.press(screen.getByTestId('send-whatsapp'));
  await waitFor(() => expect(open).toHaveBeenCalled());
  expect(open.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/5491155551234\?text=/);

  // 5. deposit confirms the order
  await go(`/order/${order.id}/payment`);
  await fireEvent.press(await screen.findByTestId('quick-deposit'));
  expect(screen.getByTestId('payment-amount').props.value).toBe('10.10');
  await fireEvent.press(screen.getByTestId('save-payment'));
  await waitFor(async () => expect(await repo().getOrder(order.id)).toMatchObject({ paid: 1010, status: 'confirmed' }));

  // 6. delivered → this month's profit
  await repo().updateOrder(order.id, { customer: 'Marta Gómez', due_date: today, delivery_fee: 100 });
  await go(`/order/${order.id}`);
  await fireEvent.press(await screen.findByTestId('set-delivered'));
  await waitFor(async () => expect((await repo().getOrder(order.id))!.status).toBe('delivered'));
  await go('/');
  await fireEvent.press(await screen.findByTestId('tab-summary'));
  // flour now costs $10/kg: (2.40 + 1.20 + 6.00) / 8 = 1.20 per portion; 10 × (1.92 − 1.20)
  expect(await screen.findByTestId('month-profit')).toHaveTextContent('$7.20');
  expect(screen.getByTestId('month-sales')).toHaveTextContent('$19.20');
  expect(screen.getByTestId('month-collect')).toHaveTextContent('$10.10');
});
