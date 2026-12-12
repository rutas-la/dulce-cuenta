import { go, onboard } from './helpers/flow';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';

test.each(['/recipe/nope', '/recipe/nope/edit', '/recipe/nope/line', '/order/nope', '/order/nope/item', '/order/nope/payment', '/order/nope/message', '/ingredient/nope', '/order/nope/edit'])(
  'missing record at %s shows a message instead of crashing',
  async (url) => {
    await onboard();
    await go(url);
    expect(await screen.findByText(/no encontrad[oa]/i)).toBeTruthy();
  },
);
