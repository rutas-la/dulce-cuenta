import { go, repo, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { addDays } from '../src/domain/dates';
import { seedDemo } from '../src/services/demo';

test('repeat order copies items as a new quote next week', async () => {
  await seedDemo(repo(), today);
  const delivered = (await repo().listOrders()).find((o) => o.status === 'delivered')!;
  await go(`/order/${delivered.id}`);
  await fireEvent.press(await screen.findByTestId('repeat-order'));
  await waitFor(async () => expect(await repo().listOrders()).toHaveLength(8));
  const copy = (await repo().listOrders()).find((o) => o.id !== delivered.id && o.customer === delivered.customer && o.status === 'quote')!;
  expect(copy).toMatchObject({ due_date: addDays(today, 7), paid: 0 });
});
