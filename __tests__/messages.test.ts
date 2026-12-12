import { DEFAULT_TEMPLATES, normalizePhone, orderDetail, renderMessage, smsUrl, suggestTemplate, whatsappUrl } from '../src/domain/messages';
import { Order, OrderItem } from '../src/domain/types';

describe('normalizePhone', () => {
  it.each([
    ['+57 300 123 4567', '57', '573001234567'],
    ['300 123 4567', '57', '573001234567'],
    ['0034 612 345 678', '57', '34612345678'],
    ['612345678', '34', '34612345678'],
    ['(55) 1234-5678', '52', '525512345678'],
    ['5212345678', '52', '525212345678'],
    ['525512345678', '52', '525512345678'],
    ['11 1234-5678', '54', '5491112345678'],
    ['011 15 1234-5678', '54', '5491112345678'],
    ['0351 15 123-4567', '54', '5493511234567'],
    ['+54 9 11 1234 5678', '54', '5491112345678'],
    ['+54 11 1234 5678', '57', '5491112345678'],
  ])('%s with +%s -> %s', (raw, cc, out) => {
    expect(normalizePhone(raw, cc)).toBe(out);
  });
  it('rejects junk', () => {
    expect(normalizePhone('', '57')).toBeNull();
    expect(normalizePhone('123', '57')).toBeNull();
    expect(normalizePhone(null, '57')).toBeNull();
  });
});

describe('links', () => {
  it('builds wa.me links with encoded text', () => {
    expect(whatsappUrl('573001234567', 'Hola & ¿qué tal?')).toBe('https://wa.me/573001234567?text=Hola%20%26%20%C2%BFqu%C3%A9%20tal%3F');
    expect(whatsappUrl(null, 'x')).toBe('https://wa.me/?text=x');
    expect(smsUrl('+34', 'a b')).toBe('sms:+34?body=a%20b');
  });
});

const ts = '2026-12-01T00:00:00.000Z';
const order = (p: Partial<Order> = {}): Order => ({
  id: 'o1', customer: '  Marta  Gómez ', phone: '11 5555-1234', due_date: '2026-12-24', due_time: '18:00', status: 'quote', delivery_fee: 0,
  discount: 0, paid: 0, notes: 'secreto: no decirle el precio a la abuela', created_at: ts, updated_at: ts, ...p,
});
const items: OrderItem[] = [
  { id: 'a', order_id: 'o1', recipe_id: 'r', description: 'Torta de chocolate', qty: 1, unit_price: 3200000, unit_cost: 1500000, position: 0 },
  { id: 'b', order_id: 'o1', recipe_id: 'r2', description: 'Cupcakes', qty: 12, unit_price: 150000, unit_cost: 50000, position: 1 },
];
const ctx = (o: Order) => ({ order: o, items, businessName: 'Dulces de Lu', currency: 'ARS', depositPct: 50, roundTo: 10000 });

describe('order messages', () => {
  it('quote lists items, total, date and deposit, but never the private notes or costs', () => {
    const txt = renderMessage(DEFAULT_TEMPLATES.quote, ctx(order({ delivery_fee: 250000, discount: 100000 })));
    expect(txt).toContain('¡Hola Marta!');
    expect(txt).toContain('Dulces de Lu');
    expect(txt).toMatch(/• 1 × Torta de chocolate — \$\s?32\.000,00/);
    expect(txt).toMatch(/• 12 × Cupcakes — \$\s?18\.000,00/);
    expect(txt).toMatch(/Descuento: −\$\s?1\.000,00/);
    expect(txt).toMatch(/Envío: \$\s?2\.500,00/);
    expect(txt).toMatch(/\*Total: \$\s?51\.500,00\*/);
    expect(txt).toMatch(/24 dic 2026 a las 18:00/);
    expect(txt).toMatch(/seña \(anticipo\) de \$\s?25\.800,00/); // 50% of 51.500 rounded up to $100
    expect(txt).not.toContain('secreto');
    expect(txt).not.toMatch(/15\.000/);
    expect(txt).not.toMatch(/\{\w+\}/);
  });
  it('deposit asked discounts what was already paid', () => {
    const txt = renderMessage('{sena}', ctx(order({ paid: 2000000 })));
    expect(txt).toMatch(/\$\s?5\.000,00/);
    expect(renderMessage('{sena}', ctx(order({ paid: 9000000 })))).toMatch(/\$\s?0,00/);
  });
  it('never says "$0" to a customer', () => {
    const noDeposit = renderMessage(DEFAULT_TEMPLATES.quote, { ...ctx(order()), depositPct: 0 });
    expect(noDeposit).not.toContain('seña');
    expect(noDeposit).toMatch(/Entrega: .*\n\n¡Gracias por elegirnos!$/);
    const unpaid = renderMessage(DEFAULT_TEMPLATES.confirmed, ctx(order({ status: 'confirmed' })));
    expect(unpaid).toMatch(/El total es \$\s?50\.000,00, a pagar a la entrega/);
    expect(unpaid).not.toMatch(/Recibí/);
    const paid = renderMessage(DEFAULT_TEMPLATES.ready, ctx(order({ status: 'confirmed', paid: 5000000 })));
    expect(paid).not.toMatch(/Saldo|0,00/);
    expect(renderMessage(DEFAULT_TEMPLATES.confirmed, ctx(order({ status: 'confirmed', paid: 5000000 })))).toMatch(/ya está todo pago/);
    for (const k of Object.keys(DEFAULT_TEMPLATES) as (keyof typeof DEFAULT_TEMPLATES)[]) {
      expect(renderMessage(DEFAULT_TEMPLATES[k], ctx(order({ paid: 5000000 })))).not.toMatch(/\{\w+\}/);
    }
  });
  it('confirmed / balance / thanks show paid and balance', () => {
    const o = order({ status: 'confirmed', paid: 2500000 });
    expect(renderMessage(DEFAULT_TEMPLATES.confirmed, ctx(o))).toMatch(/Recibí \$\s?25\.000,00; quedan \$\s?25\.000,00 para pagar/);
    expect(renderMessage('{saldo}', ctx(order({ paid: 99999999 })))).toMatch(/\$\s?0,00/);
  });
  it('unknown placeholders stay and an empty business has a default', () => {
    expect(renderMessage('{nada} {negocio}', { ...ctx(order()), businessName: '  ' })).toBe('{nada} tu pastelería');
    expect(renderMessage('{fecha}', ctx(order({ due_time: null })))).toBe('24 dic 2026');
  });
  it('suggests the right template for the order state', () => {
    expect(suggestTemplate(order(), items)).toBe('quote');
    expect(suggestTemplate(order({ status: 'confirmed' }), items)).toBe('confirmed');
    expect(suggestTemplate(order({ status: 'delivered' }), items)).toBe('balance');
    expect(suggestTemplate(order({ status: 'delivered', paid: 5100000 }), items)).toBe('thanks');
  });
  it('orderDetail is one bullet per item', () => {
    expect(orderDetail(items, 'ARS').split('\n')).toHaveLength(2);
    expect(orderDetail([], 'ARS')).toBe('');
  });
});
