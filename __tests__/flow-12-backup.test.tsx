import { files, go, mockState, onboard, repo, spy, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';
import { seedDemo } from '../src/services/demo';

test('backup: save to a file, then restore it on a "new phone" after confirming', async () => {
  await seedDemo(repo(), today);
  await go('/settings');
  await fireEvent.press(await screen.findByTestId('backup-export'));
  await waitFor(() => expect(files.shareText).toHaveBeenCalled());
  const [name, json, mime] = files.shareText.mock.calls[0];
  expect(name).toMatch(/^respaldo-dulce-cuenta-\d{4}-\d{2}-\d{2}\.json$/);
  expect(mime).toBe('application/json');

  // "new phone": everything wiped
  for (const t of ['order_items', 'orders', 'recipe_lines', 'recipes', 'ingredients', 'settings']) await mockState.handle.db.runAsync(`DELETE FROM ${t}`);
  await onboard({ businessName: 'Otro' });
  files.pickTextFile.mockResolvedValueOnce('no es json').mockResolvedValueOnce(json);
  const alert = spy(jest.spyOn(Alert, 'alert')).mockImplementation(() => {});
  await go('/settings');
  await fireEvent.press(await screen.findByTestId('backup-import'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Archivo no válido', expect.any(String)));
  await fireEvent.press(screen.getByTestId('backup-import'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Restaurar respaldo', expect.stringContaining('16 ingredientes, 4 recetas y 7 pedidos'), expect.any(Array)));
  expect(await repo().listIngredients()).toHaveLength(0);
  const buttons = alert.mock.calls.find((c) => c[0] === 'Restaurar respaldo')![2] as { text: string; onPress?: () => Promise<void> }[];
  await buttons.find((b) => b.text === 'Reemplazar')!.onPress!();
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Listo', expect.any(String)));
  expect(await repo().listIngredients()).toHaveLength(16);
  expect(await repo().getSettings()).toMatchObject({ businessName: 'Dulces de Lu', currency: 'ARS' });
});
