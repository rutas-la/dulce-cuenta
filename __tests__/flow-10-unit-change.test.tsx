import { go, onboard, repo, spy } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

test('changing an ingredient from kilos to units warns about the recipes it breaks', async () => {
  await onboard();
  const i = await repo().createIngredient({ name: 'Harina', unit: 'kg', pack_qty: 1, pack_price: 100 });
  const r = await repo().createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: 'u' });
  await repo().addLine(r.id, { ingredient_id: i.id, qty: 300, unit: 'g' });
  const alert = spy(jest.spyOn(Alert, 'alert')).mockImplementation(() => {});
  await go(`/ingredient/${i.id}`);
  await fireEvent.press(await screen.findByTestId('unit-u'));
  await fireEvent.press(screen.getByTestId('save-ingredient'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Revisa tus recetas', expect.stringContaining('Torta'), expect.any(Array)));
  expect((await repo().getIngredient(i.id))!.unit).toBe('kg'); // nothing saved before confirming
});
