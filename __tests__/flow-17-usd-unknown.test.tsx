import { go, mockState } from './helpers/flow';
import { screen } from 'expo-router/testing-library';

test('USD without a known country leaves the WhatsApp code empty instead of guessing 1', async () => {
  mockState.locale = { currencyCode: 'USD' };
  await go('/');
  expect(await screen.findByText(/Cobra lo justo/)).toBeTruthy();
  expect(screen.getByTestId('country-code').props.value).toBe('');
});
