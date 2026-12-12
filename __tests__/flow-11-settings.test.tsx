import { files, go, onboard, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('settings: rates validate, currency with other decimals is blocked once there are prices, CSV is Pro', async () => {
  await onboard();
  await repo().createIngredient({ name: 'Harina', unit: 'kg', pack_qty: 1, pack_price: 100 });
  await go('/settings');
  await fireEvent.changeText(await screen.findByTestId('settings-deposit'), '150');
  await fireEvent.press(screen.getByTestId('save-settings'));
  expect(await screen.findByText('Entre 0 y 100')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('settings-deposit'), '40');
  await fireEvent.press(screen.getByText('COP'));
  await fireEvent.press(screen.getByTestId('save-settings'));
  expect(await screen.findByText(/distinta cantidad de decimales/)).toBeTruthy();
  await fireEvent.press(screen.getByText('USD'));
  await fireEvent.changeText(screen.getByTestId('settings-oven'), '1,50');
  await fireEvent.press(screen.getByTestId('save-settings'));
  await waitFor(async () => expect(await repo().getSettings()).toMatchObject({ depositPct: 40, ovenRate: 150 }));
  await fireEvent.press(screen.getByTestId('export-csv'));
  expect(await screen.findByText(/Exportar a Excel es parte de Pro/)).toBeTruthy();
  expect(files.shareText).not.toHaveBeenCalled();
});
