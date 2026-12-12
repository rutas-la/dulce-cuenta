import { go, onboard, repo, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { addDays } from '../src/domain/dates';

test('double tap on "Guardar" registers one payment only', async () => {
  await onboard();
  const o = await repo().createOrder({ customer: 'Ana', due_date: addDays(today, 2) });
  await go(`/order/${o.id}/payment`);
  await fireEvent.changeText(await screen.findByTestId('payment-amount'), '10');
  const btn = screen.getByTestId('save-payment');
  await Promise.all([fireEvent.press(btn), fireEvent.press(btn), fireEvent.press(btn)]);
  await waitFor(async () => expect((await repo().getOrder(o.id))!.paid).toBe(1000));
  await new Promise((r) => setTimeout(r, 50));
  expect((await repo().getOrder(o.id))!.paid).toBe(1000);
});
