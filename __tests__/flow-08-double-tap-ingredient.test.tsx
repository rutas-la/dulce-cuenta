import { go, onboard, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('double tap on "Guardar" creates one ingredient only', async () => {
  await onboard();
  await go('/ingredient/new');
  await fireEvent.changeText(await screen.findByTestId('ingredient-name'), 'Cacao');
  await fireEvent.changeText(screen.getByTestId('pack-price'), '5');
  const btn = screen.getByTestId('save-ingredient');
  await Promise.all([fireEvent.press(btn), fireEvent.press(btn)]);
  await waitFor(async () => expect(await repo().listIngredients()).toHaveLength(1));
  await new Promise((r) => setTimeout(r, 50));
  expect(await repo().listIngredients()).toHaveLength(1);
});
