import { describe, expect, test } from 'vitest';
import {
  load, email, order, parseOrder, parseAs,
} from './gas.js';

const gas = load();
const pattern = (name) => gas.run(name);
// The first capture group of `regex` in `text`, or null
const capture = (regex, text) => {
  const match = text.match(regex);
  return match && match[1];
};
// The source with that name: a sender, or a payments entry
const source = (name, payment = false) => gas.run('sources()')
  .find((s) => s.name === name && Boolean(s.payment) === payment);
// Parses an invented email with a payments entry
const parsePayment = (name, subject, body) => {
  const fresh = load();
  const entry = fresh.run('sources()')
    .find((s) => s.name === name && s.payment);
  const from = 'Sender <info@example.com>';
  return fresh.parse(entry, email({ from, subject, body }));
};

// Each case is [text, what the pattern gives]: the captured amount or date,
// or whether the subject matches.
describe('generic patterns', () => {
  test.each([
    ['Total $ 1.234,56', '1.234,56'],
    ['Total a pagar: ARS 500', '500'],
    ['Importe AR$ 20', '20'],
    ['Monto $5', '5'],
    ['Saldo actual $ 10', '10'],
    ['Vence el 10 de diciembre $ 10', '10'],
    ['Vence el 10/12/2026 $ 10', '10'],
    ['Subtotal $ 100', null],
    ['Total US$ 10', null],
    ['Total U$S 10', null],
    [`Total ${'x'.repeat(41)} $ 5`, null],
    ['Envío $ 10', null],
  ])('AMOUNT_ARS in %j gives %j', (text, amount) => {
    expect(capture(pattern('AMOUNT_ARS'), text)).toBe(amount);
  });

  test.each([
    ['USD 10', '10'],
    ['US$ 10,50', '10,50'],
    ['u$s 7', '7'],
    ['$ 10', null],
  ])('AMOUNT_USD in %j gives %j', (text, amount) => {
    expect(capture(pattern('AMOUNT_USD'), text)).toBe(amount);
  });

  test.each([
    ['Vencimiento: 05/02/2026', '05/02/2026'],
    ['Vence el 5/2/26', '5/2/26'],
    ['Fecha 05/02/2026', null],
    ['Vencimiento: 5 feb 2026', null],
    ['Vence el 10 de diciembre', '10 de diciembre'],
    ['Vence el 10 de enero de 2027', '10 de enero de 2027'],
  ])('DUE_DATE in %j gives %j', (text, date) => {
    expect(capture(pattern('DUE_DATE'), text)).toBe(date);
  });

  test.each([
    ['Tarjeta de credito', true],
    ['tarjeta de crédito', true],
    ['Credit card', true],
    ['En 3 cuotas', true],
    ['Tarjeta de débito', false],
    ['Dinero en cuenta', false],
  ])('CREDIT_CARD on %j is %s', (text, matches) => {
    expect(pattern('CREDIT_CARD').test(text)).toBe(matches);
  });

  test.each([
    ['Tu recibo', true],
    ['Pagaste a Alex', true],
    ['Your purchase', true],
    ['Payment received', true],
    ['Oferta especial', false],
  ])('RECEIPT on %j is %s', (text, matches) => {
    expect(pattern('RECEIPT').test(text)).toBe(matches);
  });

  test.each([
    ['Recibiste dinero', true],
    ['Tu devolución', true],
    ['Pago rechazado', true],
    ['Pago pendiente', true],
    ['Falló tu pago', true],
    ['Payment failed', true],
    ['Pagaste a Alex', false],
  ])('NOT_PAID on %j is %s', (text, matches) => {
    expect(pattern('NOT_PAID').test(text)).toBe(matches);
  });
});

describe('card statements', () => {
  test.each([
    ['Resumen de tu tarjeta Visa', true],
    ['Tu Mastercard: resumen disponible', true],
    ['Resumen American Express', true],
    ['Resumen de cuenta', false],
    ['Tu tarjeta Visa', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(source('Santander').subject.test(subject)).toBe(matches);
  });

  test.each([
    ['amount', '$ 1.000,00 Saldo en pesos', '1.000,00'],
    ['amount', '$ 5 Saldo en dólares', null],
    ['amount', 'U$ 5 Saldo en pesos', null],
    ['usd', 'USD 10,00 Saldo en dólares', '10,00'],
    ['usd', 'U$S 10 Saldo en dolares', '10'],
    ['usd', 'USD 10 Saldo en pesos', null],
    ['due', '10 diciembre 2026 Fecha de vencimiento', '10 diciembre 2026'],
    ['due', '10/12/2026 Fecha de vencimiento', null],
  ])('Brubank %s in %j gives %j', (field, text, value) => {
    expect(capture(source('Brubank')[field], text)).toBe(value);
  });

  test.each([
    ['amount', 'Saldo en pesos: 1.500,00', '1.500,00'],
    ['amount', 'Saldo en pesos: $ 1.500', '1.500'],
    ['amount', 'Saldo en dólares: 5', null],
    ['usd', 'Saldo en dólares: U$S 20', '20'],
    ['usd', 'Saldo en dolares: 20', '20'],
    ['usd', 'Saldo en pesos: 20', null],
    ['due', 'Vencimiento: 10 Dic. 2026', '10 Dic. 2026'],
    ['due', 'Vencimiento: 10 diciembre 26', '10 diciembre 26'],
    ['due', 'Vencimiento: 10/12/2026', null],
  ])('Galicia %s in %j gives %j', (field, text, value) => {
    expect(capture(source('Galicia')[field], text)).toBe(value);
  });

  test.each([
    ['Ya podés pagar tu tarjeta de crédito', true],
    ['Ya podes pagar la tarjeta', true],
    ['Ya podés pagar tu factura', false],
  ])('the call to pay %j is a statement: %s', (subject, matches) => {
    expect(source('Santander').subject.test(subject)).toBe(matches);
  });

  test('paying a statement is not a new one', () => {
    expect(source('Santander').excludeSubject.test(
      'Pagaste el resumen de tu tarjeta Visa')).toBe(true);
  });

  test.each(['Santander', 'Mercado Pago'])(
    'a %s statement with a due date and total is a row to pay', (name) => {
      const { rows } = parseAs(name, 'Ya podés pagar tu tarjeta',
        'Vence el 20 de enero\n$ 123.456 78\nEvitá intereses');
      expect(Array.from(rows, (r) => [r.ars, r.status, r.due.getDate()]))
        .toEqual([[123456, 'Pagar', 20]]);
    });

  const confirmation = (name) => gas.run('sources()')
    .find((s) => s.name === name && s.settlesOnly);

  test('every card has a payment confirmation, from its own sender', () => {
    const cards = gas.run('CREDIT_CARDS').map((card) => card.name || card);
    expect(cards.map((name) => confirmation(name).from))
      .toEqual(cards.map((name) => source(name).from));
  });

  test.each([
    ['Pagaste tu tarjeta de crédito', true],
    ['Pagaste tu tarjeta Visa', true],
    ['Pagaste el resumen de tu tarjeta', true],
    ['Recibimos el pago de la tarjeta', true],
    ['Pagaste a Alex con tarjeta de crédito', false],
    ['Pagaste tu tarjeta de débito', false],
    ['Ya podés pagar tu tarjeta de crédito', false],
  ])('the card payment subject %j matches: %s', (subject, matches) => {
    expect(confirmation('Santander').subject.test(subject)).toBe(matches);
  });

  test('a rejected card payment is excluded', () => {
    expect(confirmation('Santander').excludeSubject.test(
      'Pago de tarjeta rechazado')).toBe(true);
  });

  test.each([
    ['Pagaste $ 300', '300'],
    ['Pago de $ 300', '300'],
    ['Total $ 1.300,50', '1.300,50'],
    ['Saldo $ 300', null],
  ])('the card payment amount in %j gives %j', (text, amount) => {
    expect(capture(confirmation('Santander').amount, text)).toBe(amount);
  });

  test.each([
    ['Pagaste tu tarjeta de crédito', 'Mercado Pago'],
    ['Pagaste tu tarjeta Galicia', 'Galicia'],
  ])('the card paid in %j is %s', (subject, card) => {
    const fresh = load();
    const entry = fresh.run('sources()')
      .find((s) => s.name === 'Mercado Pago' && s.settlesOnly);
    const { rows } = fresh.parse(entry, email({
      from: 'Mercado Pago <info@example.com>',
      subject,
      body: 'Pagaste $ 1.300\n50',
    }));
    expect(Array.from(rows, (r) => [r.detail, r.ars, r.payment, r.settlesOnly]))
      .toEqual([[card, 1300, true, true]]);
  });
});

describe('bills', () => {
  test.each([
    ['Tu factura', true],
    ['Aviso de vencimiento', true],
    ['Promo del mes', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(source('Edenor').subject.test(subject)).toBe(matches);
  });

  test('a bill is to pay, with its due date', () => {
    const [row] = parseAs('Edenor', 'Tu factura',
      'Total a pagar $ 1.000 Vencimiento: 05/02/2026').rows;
    expect([row.ars, row.status, row.due.getMonth()])
      .toEqual([1000, 'Pagar', 1]);
  });

  test('installments give one row each', () => {
    const { rows } = parseAs('AYSAM', 'Factura',
      'CUOTA 1: $ 100,00 VTO: 05/02/2026 CUOTA 2: $ 200,00 VTO: 05/03/2026');
    expect(Array.from(rows, (r) => [r.detail, r.ars, r.due.getMonth()]))
      .toEqual([['CUOTA 1', 100, 1], ['CUOTA 2', 200, 2]]);
  });

  test('installments without a due date go to review', () => {
    const result = parseAs('AYSAM', 'Factura', 'CUOTA 1: $ 100,00');
    expect(result).toEqual({ review: 'no item found' });
  });

  test.each([
    ['Tu póliza por vencer', true],
    ['Tu factura', false],
  ])('the home insurance subject %j matches: %s', (subject, matches) => {
    expect(source('La Segunda').subject.test(subject)).toBe(matches);
  });
});

describe('subscriptions', () => {
  test.each([
    ['Tu recibo de Netflix', true],
    ['Nuevos estrenos', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(source('Netflix').subject.test(subject)).toBe(matches);
  });

  test('a credit card charge is skipped', () => {
    const result = parseAs('Netflix', 'Tu recibo',
      'USD 10 Tarjeta de crédito');
    expect([result.rows.length, result.skip]).toEqual([0, 'skipIf matched']);
  });

  test('a debit card charge gives a row', () => {
    const { rows } = parseAs('Netflix', 'Tu recibo',
      'USD 10 Tarjeta de débito');
    expect([rows[0].usd, rows[0].ars]).toEqual([10, 10000]);
  });
});

describe('purchases', () => {
  test.each([
    ['Compraste una lámpara', true],
    ['Tu compra está en camino', true],
    ['Ofertas para vos', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(source('MercadoLibre').subject.test(subject)).toBe(matches);
  });

  test('a credit card purchase is skipped', () => {
    const result = parseAs('MercadoLibre', 'Compraste',
      'Pagaste con tarjeta de crédito Total $ 100');
    expect([result.rows.length, result.skip]).toEqual([0, 'skipIf matched']);
  });

  test.each([
    'Pagaste con débito', 'Pagaste con dinero disponible',
    'Pagaste con dinero en cuenta', 'Pagaste con Mercado Pago',
  ])('a purchase with %j gives a row', (method) => {
    const { rows } = parseAs('MercadoLibre', 'Compraste',
      `${method} Total $ 100`);
    expect(rows[0].ars).toBe(100);
  });

  test('onlyIf not matching goes to review', () => {
    const result = parseAs('MercadoLibre', 'Compraste', 'Total $ 100');
    expect(result).toEqual({ review: 'onlyIf did not match' });
  });
});

describe('delivery and groceries', () => {
  test.each([
    ['PedidosYa', 'Ya confirmamos tu pedido', true],
    ['PedidosYa', 'Tu recibo', true],
    ['PedidosYa', 'Probá Plus', true],
    ['PedidosYa', 'Cupón de descuento', false],
    ['Rappi', 'Tu orden', true],
    ['Rappi', 'Rappi Prime', true],
    ['Rappi', 'Cupón de descuento', false],
    ['Uber Eats', 'Tu pedido de Uber Eats', true],
    ['Uber Eats', 'Tu viaje', false],
    ['Jumbo', 'Tu compra online', true],
    ['Jumbo', 'Ofertas de la semana', false],
  ])('%s: the subject %j matches: %s', (name, subject, matches) => {
    expect(source(name).subject.test(subject)).toBe(matches);
  });

  test('a market order is rerouted to groceries', () => {
    const [row] = parseOrder(order('PedidosYa Market - Centro', 200)).rows;
    expect([row.detail, row.category])
      .toEqual(['PedidosYa Market', 'Supermercado']);
  });

  test('a restaurant order stays in delivery', () => {
    const [row] = parseOrder(order('Some Grill', 200)).rows;
    expect([row.detail, row.category]).toEqual(['PedidosYa', 'Delivery']);
  });
});

describe('health and transport', () => {
  test.each([
    ['OSDE', 'Tu factura', true],
    ['OSDE', 'Cuota de diciembre', true],
    ['OSDE', 'Factura disponible', true],
    ['OSDE', 'Novedades', false],
    ['Uber', 'Tu viaje del lunes', true],
    ['Uber', 'Your trip', true],
    ['Uber', 'Ofertas', false],
    ['Cabify', 'Recibo de tu viaje', true],
    ['Cabify', 'Ofertas', false],
  ])('%s: the subject %j matches: %s', (name, subject, matches) => {
    expect(source(name).subject.test(subject)).toBe(matches);
  });

  test.each([
    ['Your Uber Eats trip', true],
    ['Your trip', false],
  ])('Uber: the subject %j is excluded: %s', (subject, excluded) => {
    expect(source('Uber').excludeSubject.test(subject)).toBe(excluded);
  });
});

describe('payments', () => {
  test.each([
    ['Pagaste a Alex', true],
    ['Transferiste a Alex', true],
    ['Enviaste dinero', true],
    ['Resumen de cuenta', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(source('Mercado Pago', true).subject.test(subject)).toBe(matches);
  });

  test.each([
    ['Pagaste en Mercado Libre', true],
    ['Pagaste en MercadoLibre', true],
    ['Pago rechazado', true],
    ['Recibiste dinero', true],
    ['Pagaste a Alex', false],
  ])('the subject %j is excluded: %s', (subject, excluded) => {
    const regex = source('Mercado Pago', true).excludeSubject;
    expect(regex.test(subject)).toBe(excluded);
  });

  test.each([
    ['Pagaste tu factura de Edenor', 'Edenor'],
    ['Pagaste a Alex', 'Alex'],
    ['Pagaste $1.000,00 a Alex', 'Alex'],
    ['Pagaste $ 5 a Alex', 'Alex'],
    ['Pago aprobado en Some Shop', 'Some Shop'],
    ['Compraste a Some Shop', 'Some Shop'],
    ['Pago de Expensas', 'Expensas'],
    ['Transferiste a Alex', 'Alex'],
    ['Transferencia a Alex', 'Alex'],
    ['Enviaste dinero a Alex', 'Alex'],
    ['Pago aprobado', null],
  ])('the payee in %j is %j', (subject, payee) => {
    expect(capture(source('Mercado Pago', true).payee, subject)).toBe(payee);
  });

  test.each([
    ['Pagaste $ 100', '100'],
    ['Transferiste $ 1.000', '1.000'],
    ['Enviaste $ 5', '5'],
    ['Pago de $ 7', '7'],
    ['Saldo $ 5', null],
  ])('the amount in %j is %j', (text, amount) => {
    expect(capture(source('Mercado Pago', true).amount, text)).toBe(amount);
  });

  test('a payment is named after the payee, in its category', () => {
    const { rows } = parsePayment('Mercado Pago', 'Pagaste a Netflix',
      'Pagaste $ 100');
    expect([rows[0].detail, rows[0].category, rows[0].payment])
      .toEqual(['Netflix', 'Suscripciones', true]);
  });

  test('a payment to an unknown payee goes to its default category', () => {
    const { rows } = parsePayment('Mercado Pago', 'Pagaste a Alex',
      'Pagaste $ 100');
    expect([rows[0].detail, rows[0].category, rows[0].status])
      .toEqual(['Alex', 'Compras', 'Pagado']);
  });

  test('a gateway payment is named after the payee, as a bill', () => {
    const { rows } = parsePayment('Cajero24',
      'Pagaste $1.000,00 a Cooperativa Eléctrica Sur',
      'se acreditó el pago de $1.000,00');
    expect([rows[0].detail, rows[0].category, rows[0].ars, rows[0].status])
      .toEqual(['Cooperativa Eléctrica Sur', 'Hogar', 1000, 'Pagado']);
  });

  test('a credit card payment is skipped', () => {
    const result = parsePayment('Mercado Pago', 'Pagaste a Alex',
      'Pagaste $ 100 con tarjeta de crédito');
    expect([result.rows.length, result.skip]).toEqual([0, 'skipIf matched']);
  });

  test.each(['Pagaste $ 100', ''])(
    'a bill payment gateway email with body %j is skipped', (body) => {
      const result = parsePayment('Pagomiscuentas', 'Pagaste', body);
      expect([result.rows.length, result.skip])
        .toEqual([0, 'skipIf matched']);
    });
});

describe('wallets and banks', () => {
  test('no payment sender adds bills to pay', () => {
    const statuses = gas.run('sources()')
      .filter((s) => s.payment).map((s) => s.status);
    expect([...new Set(statuses)]).toEqual(['Pagado']);
  });
});

describe('payments from any sender', () => {
  const otros = () => source('Otros pagos', true);

  test.each([
    ['Tu pago fue acreditado', true],
    ['Pago ha sido aprobado', true],
    ['Pago exitoso', true],
    ['Confirmación de pago', true],
    ['Comprobante de tu compra', true],
    ['Recibimos tu pago', true],
    ['Compra aprobada', true],
    ['Gracias por tu compra', true],
    ['Payment confirmation', true],
    ['Payment successful', true],
    ['Tu pago', false],
    ['Nueva compra disponible', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(otros().subject.test(subject)).toBe(matches);
  });

  test.each([
    ['Pago rechazado', true],
    ['Tu factura vence mañana', true],
    ['Vencimiento de tu pago', true],
    ['Recordatorio de pago', true],
    ['Payment reminder', true],
    ['Payment due', true],
    ['Pago aprobado', false],
    ['Payment received', false],
  ])('the subject %j is excluded: %s', (subject, excluded) => {
    expect(otros().excludeSubject.test(subject)).toBe(excluded);
  });

  test.each([
    ['Pago realizado a Some Shop.', 'Some Shop'],
    ['Compra aprobado en Some Shop', 'Some Shop'],
    ['Pago acreditado en Some Shop', 'Some Shop'],
    ['Pago aprobado', null],
  ])('the payee in %j is %j', (subject, payee) => {
    expect(capture(otros().payee, subject)).toBe(payee);
  });
});

describe('airlines', () => {
  const parse = (body) => gas.parse(gas.source('JetSmart'), email({
    from: 'JetSMART <info@mg.jetsmart.com>',
    subject: 'Confirmación de compra',
    body,
  }));

  test.each([
    ['Confirmación de compra', true],
    ['Confirmacion de compra', true],
    ['Ofertas de vuelos', false],
  ])('the subject %j matches: %s', (subject, matches) => {
    expect(source('JetSmart').subject.test(subject)).toBe(matches);
  });

  test.each([
    'Aerolíneas Argentinas', 'Flybondi', 'JetSmart', 'LATAM', 'Sky Airline',
    'GOL Linhas', 'Azul Linhas', 'Copa Airlines', 'Avianca', 'Iberia',
    'Air Europa',
  ])('%s reads purchases into Vacaciones', (name) => {
    const airline = source(name);
    expect([airline.category, airline.status])
      .toEqual(['Vacaciones', 'Pagado']);
    expect(airline.subject.test('Confirmación de tu compra')).toBe(true);
    expect(airline.subject.test('Confirmación de tu reserva')).toBe(false);
  });

  test('the total paid is read, not its parts', () => {
    const [row] = parse('Tarifa base: ARS $ 1.000,00\n'
      + 'TOTAL de Pago: ARS $ 1.500,50').rows;
    expect([row.ars, row.category, row.status])
      .toEqual([1500, 'Vacaciones', 'Pagado']);
  });

  test('a credit card purchase adds no row', () => {
    expect(parse('Tarjeta de crédito\nTOTAL de Pago: ARS $ 10').rows)
      .toHaveLength(0);
  });

  test('without the total it goes to review', () => {
    expect(parse('Gracias')).toEqual({ review: 'no amount found' });
  });
});
