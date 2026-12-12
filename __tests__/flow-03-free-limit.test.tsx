import { go, onboard, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('free plan: 5 recipes, then the paywall (button, deep link and duplicate)', async () => {
  await onboard();
  for (let i = 0; i < 5; i++) await repo().createRecipe({ name: `R${i}`, yield_qty: 1, yield_unit: 'u' });
  await go('/?tab=recipes');
  expect(await screen.findByText('5 de 5 recetas del plan gratis')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('add-recipe'));
  expect(await screen.findByText(/Llegaste a 5 recetas/)).toBeTruthy();

  await go('/recipe/new');
  expect(await screen.findByText(/Llegaste a 5 recetas/)).toBeTruthy();

  const [r] = await repo().listRecipes();
  await go(`/recipe/${r.id}`);
  await fireEvent.press(await screen.findByTestId('duplicate-recipe'));
  expect(await screen.findByText(/Llegaste a 5 recetas/)).toBeTruthy();
  expect(await repo().countRecipes()).toBe(5);
});
