import { go, onboard, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('double tap on "Duplicar" with 4 recipes creates only the 5th (audit #5)', async () => {
  await onboard();
  for (let i = 0; i < 4; i++) await repo().createRecipe({ name: `R${i}`, yield_qty: 1, yield_unit: 'u' });
  const [r] = await repo().listRecipes();
  await go(`/recipe/${r.id}`);
  const btn = await screen.findByTestId('duplicate-recipe');
  await Promise.all([fireEvent.press(btn), fireEvent.press(btn), fireEvent.press(btn)]);
  await waitFor(async () => expect(await repo().countRecipes()).toBe(5));
  await screen.findByText('nunca').catch(() => undefined);
  expect(await repo().countRecipes()).toBe(5);
});
