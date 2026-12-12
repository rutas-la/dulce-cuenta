import { csvFormatFor, esc, ordersCsv, quoteHtml } from '../src/domain/exporters';
import { Order, OrderItem } from '../src/domain/types';

const ts = '2026-12-01T00:00:00.000Z';
const order = (p: Partial<Order> = {}): Order => ({
  id: 'o1', customer: 'Ana', phone: '123', due_date: '2026-12-24', due_time: null, status: 'quote', delivery_fee: 0, discount: 0, paid: 0,
  notes: null, created_at: ts, updated_at: ts, ...p,
});
const item = (p: Partial<OrderItem> = {}): OrderItem => ({
  id: 'i', order_id: 'o1', recipe_id: null, description: 'Torta', qty: 1, unit_price: 100000, unit_cost: 40000, position: 0, ...p,
});

describe('csv', () => {
  it('uses ; and decimal comma where Excel expects them', () => {
    expect(csvFormatFor('ARS')).toEqual({ sep: ';', dec: ',' });
    expect(csvFormatFor('MXN')).toEqual({ sep: ',', dec: '.' });
  });
  it('one row per order with totals, sorted by date, with BOM and formula injection guard', () => {
    const csv = ordersCsv(
      [order({ id: 'b', due_date: '2026-12-25', customer: '=HYPERLINK("x")', paid: 50000, notes: 'a;b\nc' }), order({ id: 'a', due_date: '2026-12-01', status: 'delivered' })],
      [item({ order_id: 'b', qty: 2 }), item({ order_id: 'a', qty: 1.5, description: 'Alfajores' })],
      'ARS',
    );
    expect(csv.startsWith('﻿')).toBe(true);
    const rows = csv.slice(1).trim().split('\r\n');
    expect(rows[0]).toBe('entrega;hora;cliente;telefono;estado;detalle;total;cobrado;saldo;costo;ganancia;notas');
    expect(rows[1]).toBe('2026-12-01;;Ana;123;Entregado;1,5 x Alfajores;1500,00;0,00;1500,00;600,00;900,00;');
    expect(rows[2]).toContain(`'=HYPERLINK(""x"")`);
    expect(rows[2]).toContain('2000,00;500,00;1500,00;800,00;1200,00');
    expect(csv).toContain('"a;b\nc"');
  });
  it('negative numbers stay numbers so Excel can add them', () => {
    const csv = ordersCsv([order({ paid: 200000, status: 'delivered' })], [item({ unit_cost: 150000 })], 'ARS');
    const row = csv.slice(1).trim().split('\r\n')[1].split(';');
    expect(row[8]).toBe('-1000,00'); // saldo: paid more than the total
    expect(row[10]).toBe('-500,00'); // ganancia
    expect(ordersCsv([order({ customer: '-1+1' })], [], 'ARS')).toContain("'-1+1");
  });
});

describe('quote html', () => {
  const opts = { businessName: '<b>Lu</b>', currency: 'ARS', depositPct: 50, roundTo: 0, today: '2026-12-10' };
  it('escapes every user text and hides private notes and costs', () => {
    const html = quoteHtml(order({ customer: '<script>alert(1)</script>', notes: 'NOTA PRIVADA', discount: 10000, delivery_fee: 5000 }), [item({ description: '"><img src=x onerror=1>' })], opts);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;b&gt;Lu&lt;/b&gt;');
    expect(html).not.toContain('NOTA PRIVADA');
    expect(html).not.toContain('400,00');
    expect(html).toMatch(/Total<\/td><td class="n">\$\s?950,00/);
    expect(html).toMatch(/seña \(anticipo\) de <b>\$\s?475,00/);
    expect(html).toContain('Descuento');
    expect(html).toContain('Envío');
  });
  it('deposit asked is net of what was paid; title follows the status', () => {
    expect(quoteHtml(order({ paid: 20000 }), [item()], opts)).toMatch(/seña \(anticipo\) de <b>\$\s?300,00/);
    expect(quoteHtml(order({ paid: 50000 }), [item()], opts)).not.toContain('seña');
    expect(quoteHtml(order({ status: 'confirmed' }), [item()], opts)).toContain('<title>Detalle del pedido</title>');
    expect(quoteHtml(order(), [item()], opts)).toContain('<title>Presupuesto</title>');
  });
  it('no deposit box once confirmed; shows paid and balance', () => {
    const html = quoteHtml(order({ status: 'confirmed', paid: 30000 }), [item()], opts);
    expect(html).not.toContain('seña');
    expect(html).toMatch(/Pagado: <b>\$\s?300,00<\/b> · Saldo: <b>\$\s?700,00/);
  });
  it('esc', () => expect(esc(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;'));
});
