import { files, go, onboard, repo, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { addDays } from '../src/domain/dates';

test('home reminds to save a backup when there is data and none in 14 days; saving one clears it (audit #8)', async () => {
  await onboard({ lastBackupAt: addDays(today, -20) });
  await repo().createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: 'tortas' });
  await go('/');
  expect(await screen.findByText(/Hace 20 días que no guardas un respaldo/)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('backup-reminder'));
  await fireEvent.press(await screen.findByTestId('backup-export'));
  await waitFor(() => expect(files.shareText).toHaveBeenCalled());
  await waitFor(async () => expect((await repo().getSettings()).lastBackupAt).toBe(today));
});
