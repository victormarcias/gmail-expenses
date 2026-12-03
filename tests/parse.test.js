import { describe, expect, test } from 'vitest';
import {
  load, email, thread, order, parseOrder, parseAs,
  totals,
} from './gas.js';

describe('orders in one thread', () => {
  test('a market order, then a restaurant hours later', () => {
    const [, dinner] = thread(
      [order('PedidosYa Market - Centro', 200), order('Some Grill', 300, 5)]);
    expect(totals(parseOrder(dinner))).toEqual([300]);
  });

  test('a different shop within the window adds no row', () => {
    const [, second] = thread(
      [order('PedidosYa Market - Centro', 200), order('Some Grill', 300, 1)]);
    expect(totals(parseOrder(second))).toEqual([]);
  });

  test('an adjusted receipt adds no row', () => {
    const [first, adjusted] = thread(
      [order('Some Grill', 200), order('Some Grill', 180, 1)]);
    expect(totals(parseOrder(first))).toEqual([200]);
    expect(totals(parseOrder(adjusted))).toEqual([]);
  });

  test('the same shop again after the window', () => {
    const [, again] = thread(
      [order('Some Grill', 200), order('Some Grill', 300, 3)]);
    expect(totals(parseOrder(again))).toEqual([300]);
  });

  test('another sender or subject is not an earlier receipt', () => {
    [{ from: 'alex@example.com' }, { subject: 'Re: hola' }].forEach((extra) => {
      const [, receipt] = thread(
        [order('Some Grill', 200, 0, extra), order('Some Grill', 300, 1)]);
      expect(totals(parseOrder(receipt))).toEqual([300]);
    });
  });
});

describe('rows', () => {
  test('the total is read, not the subtotal', () => {
    const [row] = parseOrder(order('Some Grill', '1.234,5')).rows;
    expect(row.ars).toBe(1234.5);
    expect(row.category).toBe('Delivery');
    expect(row.status).toBe('Pagado');
  });

  test('no amount goes to review', () => {
    const message = order('Some Grill', 0, 0, { body: 'Hola' });
    expect(parseOrder(message)).toEqual({ review: 'no amount found' });
  });

  test('a card statement with both balances gives two rows', () => {
    const { rows } = parseAs('Santander', 'Resumen Visa',
      'Total a pagar $ 5.000,00 USD 10 Vencimiento 05/02/2026');
    expect(Array.from(rows, (r) => [r.ars, r.usd]))
      .toEqual([[5000, null], [10000, 10]]);
    expect(rows[0].due.getDate()).toBe(5);
    expect(rows[0].status).toBe('Pagar');
    expect(rows[1].note).toMatch(/USD 10 × 1000/);
  });

  test('without DolarApi the last rate is used and noted', () => {
    const saved = {
      LAST_FX_cripto: JSON.stringify({ rate: 1700, date: '2026-01-14' }),
    };
    const { rows } = parseAs('Netflix', 'Tu recibo', 'USD 10',
      { rate: null, saved });
    expect(rows[0].ars).toBe(17000);
    expect(rows[0].note).toMatch(/anterior/);
  });

  test('any other sender is named after the sender', () => {
    const { rows } = parseAs('Otros pagos', 'Pago aprobado', 'Total $ 100');
    expect(rows[0].detail).toBe('Sender');
    expect(rows[0].category).toBe('Otros');
  });
});

describe('amounts and dates', () => {
  const gas = load();

  test('amounts in either format', () => {
    const parse = gas.run('parseAmount');
    expect(parse('12.345,67')).toBe(12345.67);
    expect(parse('12,345.67')).toBe(12345.67);
    expect(parse('12.345')).toBe(12345);
    expect(parse('1234,5.')).toBe(1234.5);
    expect(parse(null)).toBe(null);
  });

  test('numeric and named dates', () => {
    const parse = gas.run('parseDate');
    ['05/02/26', '05-02-2026', '5 Feb 26', '5 febrero 2026'].forEach((text) => {
      const date = parse(text);
      expect([date.getFullYear(), date.getMonth(), date.getDate()])
        .toEqual([2026, 1, 5]);
    });
    expect(parse('5 xyz 2026')).toBe(null);
  });
});
