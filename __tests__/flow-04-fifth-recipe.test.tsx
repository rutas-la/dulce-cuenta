import { go, onboard, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('the 5th recipe can still be created and opens normally', async () => {
  await onboard();
  for (let i = 0; i < 4; i++) await repo().createRecipe({ name: `R${i}`, yield_qty: 1, yield_unit: 'u' });
  await go('/recipe/new');
  await fireEvent.changeText(await screen.findByTestId('recipe-name'), 'Quinta');
  await fireEvent.press(screen.getByTestId('save-recipe'));
  expect(await screen.findByTestId('add-line')).toBeTruthy();
  expect(screen.queryByText(/Llegaste a 5 recetas/)).toBeNull();
  expect(await repo().countRecipes()).toBe(5);
});
