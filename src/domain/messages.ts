import { formatDateHuman } from './dates';
import { formatMoney } from './money';
import { Order, OrderItem } from './types';
import { formatQty } from './units';
import { orderTotals, suggestedDeposit } from './orders';

export const DEFAULT_TEMPLATES = {
  quote:
    '¡Hola {nombre}! 🎂 Te paso el presupuesto de {negocio}:\n\n{detalle}\n\n*Total: {total}*\nEntrega: {fecha}\n\n{pedido_sena}¡Gracias por elegirnos!',
  confirmed:
    '¡Hola {nombre}! ✅ Tu pedido para el {fecha} quedó confirmado. {estado_pago}¡Gracias!',
  ready: '¡Hola {nombre}! 🎉 Tu pedido de {negocio} está listo. {saldo_pendiente}¡Que lo disfruten!',
  balance: 'Hola {nombre}, te escribe {negocio}. Te recuerdo que del pedido del {fecha} quedó un saldo de {saldo}. Cuando puedas me avisas. ¡Gracias!',
  thanks: '¡Gracias {nombre}! 💛 Recibí tu pago. Espero que hayan disfrutado el pedido. ¡Hasta la próxima! — {negocio}',
} as const;

export type TemplateKey = keyof typeof DEFAULT_TEMPLATES;

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  quote: 'Presupuesto',
  confirmed: 'Pedido confirmado',
  ready: 'Pedido listo',
  balance: 'Recordar saldo',
  thanks: 'Gracias',
};

export interface MessageContext {
  order: Order;
  items: OrderItem[];
  businessName: string;
  currency: string;
  depositPct: number;
  roundTo: number;
  locale?: string;
}

export function suggestTemplate(order: Order, items: OrderItem[]): TemplateKey {
  const t = orderTotals(order, items);
  if (order.status === 'quote') return 'quote';
  if (order.status === 'delivered') return t.balance > 0 ? 'balance' : 'thanks';
  return 'confirmed';
}

export function orderDetail(items: OrderItem[], currency: string): string {
  return items
    .map((i) => `• ${formatQty(i.qty)} × ${i.description.trim()} — ${formatMoney(Math.round(i.qty * i.unit_price), currency)}`)
    .join('\n');
}

export function renderMessage(template: string, ctx: MessageContext): string {
  const { order, items, businessName, currency, locale = 'es' } = ctx;
  const money = (c: number) => formatMoney(c, currency);
  const t = orderTotals(order, items);
  let detail = orderDetail(items, currency);
  const discount = Math.min(Math.max(0, order.discount), t.items);
  if (discount > 0) detail += `\n• Descuento: −${money(discount)}`;
  if (order.delivery_fee > 0) detail += `\n• Envío: ${money(order.delivery_fee)}`;
  const deposit = Math.max(0, suggestedDeposit(t.total, ctx.depositPct, ctx.roundTo) - order.paid);
  const values: Record<string, string> = {
    nombre: order.customer.trim().split(/\s+/)[0] ?? '',
    nombre_completo: order.customer.trim(),
    negocio: businessName.trim() || 'tu pastelería',
    detalle: detail,
    total: money(t.total),
    fecha: formatDateHuman(order.due_date, locale) + (order.due_time ? ` a las ${order.due_time}` : ''),
    sena: money(deposit),
    pagado: money(order.paid),
    saldo: money(Math.max(0, t.balance)),
    pedido_sena: deposit > 0 ? `Para confirmar el pedido te pido una seña (anticipo) de ${money(deposit)}. ` : '',
    estado_pago:
      order.paid > 0
        ? t.balance > 0
          ? `Recibí ${money(order.paid)}; quedan ${money(t.balance)} para pagar a la entrega. `
          : `Recibí ${money(order.paid)}, ya está todo pago. `
        : t.balance > 0
          ? `El total es ${money(t.total)}, a pagar a la entrega. `
          : '',
    saldo_pendiente: t.balance > 0 ? `Saldo a pagar: ${money(t.balance)}. ` : '',
  };
  return template.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? values[key] : all)).replace(/ {2,}/g, ' ');
}

/** Normalizes a phone to international digits for wa.me. Returns null when it cannot. */
export function normalizePhone(raw: string | null | undefined, defaultCountryCode: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (trimmed.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else {
    const cc = defaultCountryCode.replace(/\D/g, '');
    digits = digits.replace(/^0+/, '');
    if (cc && !digits.startsWith(cc)) digits = cc + digits;
    else if (cc && digits.startsWith(cc) && digits.length <= 10) digits = cc + digits; // local number that happens to start with cc digits
  }
  if (digits.startsWith('54')) digits = argentinaMobile(digits);
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

/**
 * Argentine mobiles on WhatsApp are 54 9 + area code + number (10 digits, no "15").
 * Locally people write "011 15 1234-5678" or "11 1234-5678".
 */
function argentinaMobile(digits: string): string {
  let national = digits.slice(2);
  if (national.startsWith('9') && national.length === 11) return digits;
  national = national.replace(/^0/, '');
  if (national.length === 12) {
    // remove the "15" mobile prefix that follows a 2-4 digit area code
    for (const areaLen of [2, 3, 4]) {
      if (national.slice(areaLen, areaLen + 2) === '15') {
        national = national.slice(0, areaLen) + national.slice(areaLen + 2);
        break;
      }
    }
  }
  return national.length === 10 ? `549${national}` : digits;
}

export function whatsappUrl(phoneDigits: string | null, text: string): string {
  const encoded = encodeURIComponent(text);
  return phoneDigits ? `https://wa.me/${phoneDigits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function smsUrl(phone: string | null, text: string): string {
  return `sms:${phone ?? ''}?body=${encodeURIComponent(text)}`;
}
