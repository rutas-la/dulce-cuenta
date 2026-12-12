import { files, go, onboard, repo, today } from './helpers/flow';
import { fireEvent, screen } from 'expo-router/testing-library';
import { seedDemo } from '../src/services/demo';

test('Pro features are gated for free users', async () => {
  await onboard();
  await seedDemo(repo(), today);
  const [order] = await repo().listOrders();

  await go('/shopping');
  expect(await screen.findByText(/Es parte de Pro/)).toBeTruthy();
  await go(`/order/${order.id}`);
  await fireEvent.press(await screen.findByTestId('quote-pdf'));
  expect(await screen.findByText(/presupuesto en PDF es parte de Pro/)).toBeTruthy();
  expect(files.sharePdf).not.toHaveBeenCalled();
  await go('/?tab=summary');
  await fireEvent.press(await screen.findByTestId('prev-month'));
  expect(await screen.findByText(/meses anteriores es parte de Pro/)).toBeTruthy();
});
