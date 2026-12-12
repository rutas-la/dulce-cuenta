import { go, repo, today } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { seedDemo } from '../src/services/demo';

test('home lists orders by group with weekly totals; demo data shows a price alert', async () => {
  await seedDemo(repo(), today);
  await go('/');
  expect(await screen.findByText(/^Hoy · 1/)).toBeTruthy();
  expect(screen.getByText(/^Mañana · 1/)).toBeTruthy();
  expect(screen.getByText(/^Presupuestos sin confirmar · 1/)).toBeTruthy();
  expect(screen.getByTestId('week-count')).toHaveTextContent('3');
  await fireEvent.press(screen.getByTestId('tab-recipes'));
  expect(await screen.findByTestId('price-alert')).toBeTruthy();
});
