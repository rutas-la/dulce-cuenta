import { go, onboard, repo, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { parseDateInput } from '../src/domain/dates';

test('the delivery date can be typed as 23/12 (audit #7)', async () => {
  await onboard();
  await go('/order/new');
  await fireEvent.changeText(await screen.findByTestId('order-customer'), 'Ana');
  await fireEvent.changeText(screen.getByTestId('order-date'), '31/2');
  await fireEvent.press(screen.getByTestId('save-order'));
  expect(await screen.findByText('Elige una fecha válida')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('order-date'), '23/12');
  await fireEvent.press(screen.getByTestId('save-order'));
  await waitFor(async () => expect(await repo().listOrders()).toHaveLength(1));
  expect((await repo().listOrders())[0].due_date).toBe(parseDateInput('23/12', today));
});
