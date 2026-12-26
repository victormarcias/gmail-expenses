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
      [order('PedidosYa Market - Centro', 200), order('Some Grill', 300, 0.2)]);
    expect(totals(parseOrder(second))).toEqual([]);
  });

  test('an adjusted receipt adds no row', () => {
    const [first, adjusted] = thread(
      [order('Some Grill', 200), order('Some Grill', 180, 0.2)]);
    expect(totals(parseOrder(first))).toEqual([200]);
    expect(totals(parseOrder(adjusted))).toEqual([]);
  });

  test.each([
    [15, []],
    [16, [300]],
  ])('the same shop again %s minutes later gives %j', (minutes, rows) => {
    const [, again] = thread(
      [order('Some Grill', 200), order('Some Grill', 300, minutes / 60)]);
    expect(totals(parseOrder(again))).toEqual(rows);
  });

  test('another sender or subject is not an earlier receipt', () => {
    [{ from: 'alex@example.com' }, { subject: 'Re: hola' }].forEach((extra) => {
      const [, receipt] = thread(
        [order('Some Grill', 200, 0, extra), order('Some Grill', 300, 0.2)]);
      expect(totals(parseOrder(receipt))).toEqual([300]);
    });
  });
});

describe('rows', () => {
  test('the total is read, not the subtotal', () => {
    const [row] = parseOrder(order('Some Grill', '1.234,5')).rows;
    expect(row.ars).toBe(1234);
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

  test.each([
    ['123.45678', 123456.78],
    ['1.234.56789', 1234567.89],
    ['12345', 12345],
  ])('cents stuck to a thousands group in %j give %s', (text, amount) => {
    expect(gas.run('parseAmount')(text)).toBe(amount);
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

  test.each([
    ['5 de febrero', new Date(2026, 0, 20), [2026, 1, 5]],
    ['5 de febrero', new Date(2026, 1, 20), [2026, 1, 5]],
    ['5 de enero', new Date(2026, 11, 20), [2027, 0, 5]],
    ['5 de febrero de 2028', new Date(2026, 0, 20), [2028, 1, 5]],
    ['5 de febrero de', new Date(2026, 0, 20), null],
  ])('the date %j, sent %s, is %j', (text, sent, expected) => {
    const date = gas.run('parseDate')(text, sent);
    expect(date && [date.getFullYear(), date.getMonth(), date.getDate()])
      .toEqual(expected);
  });
});

describe('cents', () => {
  test.each([
    '$ 1.234,99', '$ 1.234 99', '$ 1.234\n99', '$ 1.23499',
  ])('are dropped from the pesos in %j', (amount) => {
    const { rows } = parseAs('Netflix', 'Tu recibo', `Total ${amount}`);
    expect(rows[0].ars).toBe(1234);
  });

  test('are dropped from USD, after converting it', () => {
    const { rows } = parseAs('Netflix', 'Tu recibo', 'USD 1,55',
      { rate: 999 });
    expect([rows[0].usd, rows[0].ars]).toEqual([1, 1548]);
  });

  test('alone are no amount', () => {
    const result = parseAs('Netflix', 'Tu recibo', 'Total $ 0,99');
    expect(result).toEqual({ review: 'no amount found' });
  });
});

describe('emails listing several bills', () => {
  // The rows of `body`, read with a source that lists bills
  const parseItems = (body) => {
    const gas = load();
    const lister = {
      name: 'Lister',
      subject: /due/i,
      items: /(\w+): \$([\d.,]+) due (\S+)/g,
      category: 'Hogar',
      status: 'Pagar',
    };
    return gas.parse(lister, email({
      from: 'info@example.com', subject: 'Bills due', body }));
  };

  test('each bill goes in the category of the sender it names', () => {
    const { rows } = parseItems(
      'Netflix: $500 due 10/12/2026 Power: $1.000,90 due 11/12/2026');
    expect(Array.from(rows, (r) => [r.detail, r.category, r.ars, r.usd,
      r.note, r.status, r.due.getDate()])).toEqual([
      ['Netflix', 'Suscripciones', 500, null, '', 'Pagar', 10],
      ['Power', 'Hogar', 1000, null, '', 'Pagar', 11],
    ]);
  });

  test('a bill without an amount adds no row', () => {
    const { rows } = parseItems(
      'Gas: $0 due 10/12/2026 Power: $100 due 11/12/2026');
    expect(Array.from(rows, (r) => r.detail)).toEqual(['Power']);
  });

  test('no bill with an amount goes to review', () => {
    expect(parseItems('Gas: $0 due 10/12/2026'))
      .toEqual({ review: 'no item found' });
  });
});

describe('usdRate', () => {
  test('a fresh rate is saved for when the service is down', () => {
    const saved = {};
    const fresh = { rate: 1000, date: '2026-01-15', stale: false };
    expect({ ...load({ saved }).run('usdRate()') }).toEqual(fresh);
    expect(JSON.parse(saved.LAST_FX_cripto)).toEqual(fresh);
  });

  test('the rate is fetched once per run', () => {
    const gas = load();
    gas.run('usdRate()');
    gas.run('globalThis').UrlFetchApp = {
      fetch: () => { throw new Error('fetched again'); },
    };
    expect(gas.run('usdRate()').stale).toBe(false);
  });

  test('a rate of zero falls back to the saved one', () => {
    const saved = {
      LAST_FX_cripto: JSON.stringify({ rate: 1700, date: '2026-01-14' }),
    };
    const gas = load({ saved });
    gas.run('globalThis').UrlFetchApp = {
      fetch: () => ({
        getResponseCode: () => 200,
        getContentText: () => '{"venta":0,"fechaActualizacion":"2026-01-15"}',
      }),
    };
    expect({ ...gas.run('usdRate()') })
      .toEqual({ rate: 1700, date: '2026-01-14', stale: true });
  });

  test('without a rate or a saved one it fails', () => {
    expect(() => load({ rate: null }).run('usdRate()'))
      .toThrow('No dólar cripto rate available.');
  });
});

describe('firstDayRate', () => {
  // The rate of 2026-03 with `fetch` as the history
  const rate = (fetch) => {
    const gas = load({ globals: { UrlFetchApp: { fetch } } });
    return gas.run('firstDayRate')('2026-03');
  };
  const answer = (code, data) => () => ({
    getResponseCode: () => code,
    getContentText: () => JSON.stringify(data),
  });

  test('asks for day 1 of the month', () => {
    const urls = [];
    const value = rate((url) => {
      urls.push(url);
      return answer(200, { venta: 1500 })();
    });
    expect([value, urls]).toEqual([1500, [
      'https://api.argentinadatos.com/v1/cotizaciones/dolares/'
        + 'cripto/2026/03/01',
    ]]);
  });

  test.each([
    ['a missing day', answer(404, { venta: 1500 })],
    ['a zero rate', answer(200, { venta: 0 })],
    ['no rate', answer(200, {})],
    ['a failed request', () => { throw new Error('down'); }],
  ])('gives nothing on %s', (_, fetch) => {
    expect(rate(fetch)).toBeNull();
  });
});
