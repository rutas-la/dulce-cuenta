import { formatDateHuman } from './dates';
import { currencyDecimals, formatMoney, localeFor } from './money';
import { itemTotal, orderTotals, STATUS_LABELS, suggestedDeposit } from './orders';
import { Order, OrderItem } from './types';
import { formatQty } from './units';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const csvCell = (v: string | number | null, sep: string) => {
  const s = v === null ? '' : String(v);
  // avoid CSV formula injection, but keep plain numbers (also negative ones) as numbers
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s;
  return safe.includes(sep) || /["\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Excel uses ";" as the list separator wherever "," is the decimal mark (es-AR, es-ES, es-CO…). */
export function csvFormatFor(currency: string): { sep: string; dec: string } {
  const parts = new Intl.NumberFormat(localeFor(currency)).formatToParts(1.5);
  const dec = parts.find((p) => p.type === 'decimal')?.value ?? '.';
  return dec === ',' ? { sep: ';', dec: ',' } : { sep: ',', dec: '.' };
}

/** One row per order: date, customer, status, items, totals, cost and profit. */
export function ordersCsv(orders: Order[], items: OrderItem[], currency: string): string {
  const d = currencyDecimals(currency);
  const { sep, dec } = csvFormatFor(currency);
  const money = (c: number) => (c / 10 ** d).toFixed(d).replace('.', dec);
  const byOrder = new Map<string, OrderItem[]>();
  for (const it of items) byOrder.set(it.order_id, [...(byOrder.get(it.order_id) ?? []), it]);
  const rows: (string | number | null)[][] = [
    ['entrega', 'hora', 'cliente', 'telefono', 'estado', 'detalle', 'total', 'cobrado', 'saldo', 'costo', 'ganancia', 'notas'],
  ];
  const list = [...orders].sort((a, b) => a.due_date.localeCompare(b.due_date));
  for (const o of list) {
    const its = (byOrder.get(o.id) ?? []).sort((a, b) => a.position - b.position);
    const t = orderTotals(o, its);
    rows.push([
      o.due_date,
      o.due_time ?? '',
      o.customer,
      o.phone ?? '',
      STATUS_LABELS[o.status],
      its.map((i) => `${String(i.qty).replace('.', dec)} x ${i.description}`).join(' | '),
      money(t.total),
      money(o.paid),
      money(t.balance),
      money(t.cost),
      money(t.profit),
      o.notes ?? '',
    ]);
  }
  return '﻿' + rows.map((r) => r.map((c) => csvCell(c, sep)).join(sep)).join('\r\n') + '\r\n';
}

export interface QuoteOptions {
  businessName: string;
  currency: string;
  depositPct: number;
  roundTo: number;
  today: string;
}

/** Printable quote (presupuesto) for a customer. Every user text is escaped. */
export function quoteHtml(order: Order, items: OrderItem[], o: QuoteOptions): string {
  const money = (c: number) => esc(formatMoney(c, o.currency));
  const t = orderTotals(order, items);
  const deposit = Math.max(0, suggestedDeposit(t.total, o.depositPct, o.roundTo) - order.paid);
  const discount = Math.min(Math.max(0, order.discount), t.items);
  const title = order.status === 'quote' ? 'Presupuesto' : order.status === 'cancelled' ? 'Pedido cancelado' : 'Detalle del pedido';
  const rows = [...items]
    .sort((a, b) => a.position - b.position)
    .map(
      (i) =>
        `<tr><td>${esc(i.description)}</td><td class="n">${esc(formatQty(i.qty))}</td><td class="n">${money(i.unit_price)}</td><td class="n">${money(itemTotal(i))}</td></tr>`,
    )
    .join('');
  const extra = [
    discount > 0 ? `<tr><td colspan="3">Descuento</td><td class="n">−${money(discount)}</td></tr>` : '',
    order.delivery_fee > 0 ? `<tr><td colspan="3">Envío</td><td class="n">${money(order.delivery_fee)}</td></tr>` : '',
  ].join('');
  const paidRow = order.paid > 0 ? `<p>Pagado: <b>${money(order.paid)}</b> · Saldo: <b>${money(Math.max(0, t.balance))}</b></p>` : '';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${title}</title><style>
body{font-family:-apple-system,Roboto,Arial,sans-serif;color:#3B2A2F;margin:32px}
h1{color:#C2185B;margin:0 0 4px}small{color:#8A7A7E}
table{width:100%;border-collapse:collapse;margin:20px 0}td,th{padding:8px;border-bottom:1px solid #F1E4E7;text-align:left}
th{background:#FCEFF3}.n{text-align:right;white-space:nowrap}.tot td{font-weight:800;font-size:18px;border:none}
.box{background:#FFF7E6;border-radius:8px;padding:12px;margin-top:12px}
</style></head><body>
<h1>${esc(o.businessName.trim() || 'Presupuesto')}</h1>
<small>${title} · emitido el ${esc(formatDateHuman(o.today))}</small>
<p>Para: <b>${esc(order.customer)}</b><br>Entrega: <b>${esc(formatDateHuman(order.due_date))}${order.due_time ? ` · ${esc(order.due_time)}` : ''}</b></p>
<table><thead><tr><th>Producto</th><th class="n">Cant.</th><th class="n">Precio</th><th class="n">Importe</th></tr></thead>
<tbody>${rows}${extra}<tr class="tot"><td colspan="3">Total</td><td class="n">${money(t.total)}</td></tr></tbody></table>
${paidRow}
${order.status === 'quote' && deposit > 0 ? `<div class="box">Para confirmar el pedido se solicita una seña (anticipo) de <b>${money(deposit)}</b>.</div>` : ''}
</body></html>`;
}
