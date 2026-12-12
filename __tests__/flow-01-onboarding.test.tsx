import { go, repo } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test('first launch: onboarding guesses currency and country, saves the hourly rate', async () => {
  await go('/');
  expect(await screen.findByText(/Cobra lo justo/)).toBeTruthy();
  expect(screen.getByTestId('country-code').props.value).toBe('54');
  await fireEvent.changeText(screen.getByTestId('business-name'), 'Dulces de Lu');
  await fireEvent.changeText(screen.getByTestId('hourly-rate'), 'abc');
  await fireEvent.press(screen.getByTestId('start'));
  expect(await screen.findByText('Escribe un monto válido o déjalo vacío')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('hourly-rate'), '5.000');
  await fireEvent.press(screen.getByTestId('start'));
  expect(await screen.findByText('Todavía no hay pedidos')).toBeTruthy();
  expect(await repo().getSettings()).toMatchObject({ businessName: 'Dulces de Lu', currency: 'ARS', countryCode: '54', hourlyRate: 500000, onboarded: true });
});
