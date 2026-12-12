import { answerAlerts, go, onboard, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('deleting an ingredient used in a recipe warns which recipes and removes it after confirming', async () => {
  await onboard();
  const i = await repo().createIngredient({ name: 'Harina', unit: 'kg', pack_qty: 1, pack_price: 100 });
  const r = await repo().createRecipe({ name: 'Torta', yield_qty: 1, yield_unit: 'u' });
  await repo().addLine(r.id, { ingredient_id: i.id, qty: 1, unit: 'kg' });
  const alert = answerAlerts('Borrar');
  await go(`/ingredient/${i.id}`);
  await fireEvent.press(await screen.findByTestId('delete-ingredient'));
  await waitFor(async () => expect(await repo().listIngredients()).toHaveLength(0));
  expect(alert.mock.calls[0][1]).toContain('Se usa en Torta');
  expect(await repo().listLines(r.id)).toEqual([]);
});
