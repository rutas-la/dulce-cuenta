import { files, go, mockState, onboard, repo, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { seedDemo } from '../src/services/demo';

test('Pro users get the shopping list, PDF quotes, past months and CSV', async () => {
  mockState.pro = true;
  await onboard();
  await seedDemo(repo(), today);
  const [order] = await repo().listOrders();
  await go('/shopping');
  expect(await screen.findByText('Harina 0000')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('share-list'));
  await waitFor(() => expect(files.shareText).toHaveBeenCalledWith(expect.stringMatching(/^compras-/), expect.stringContaining('☐ Harina 0000'), 'text/plain'));
  await go(`/order/${order.id}`);
  await fireEvent.press(await screen.findByTestId('quote-pdf'));
  await waitFor(() => expect(files.sharePdf).toHaveBeenCalledTimes(1));
  expect(files.sharePdf.mock.calls[0][0]).toContain('Dulces de Lu');
  await go('/?tab=summary');
  await fireEvent.press(await screen.findByTestId('prev-month'));
  expect(screen.queryByText(/meses anteriores es parte de Pro/)).toBeNull();
  await go('/settings');
  await fireEvent.press(await screen.findByTestId('export-csv'));
  await waitFor(() => expect(files.shareText).toHaveBeenCalledWith(expect.stringMatching(/^pedidos-.*\.csv$/), expect.stringContaining('Marta Gómez'), 'text/csv'));
});
