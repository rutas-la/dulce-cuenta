import { go, mockState } from './helpers/flow';
import { screen } from 'expo-router/testing-library';

test('a baker in Ecuador (pays in USD) gets WhatsApp code 593, not 1 (audit #2)', async () => {
  mockState.locale = { currencyCode: 'USD', regionCode: 'EC' };
  await go('/');
  expect(await screen.findByText(/Cobra lo justo/)).toBeTruthy();
  expect(screen.getByTestId('country-code').props.value).toBe('593');
});
