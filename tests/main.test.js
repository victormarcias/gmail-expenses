import { describe, expect, it } from 'vitest';
import { email, load, order } from './gas.js';

const HOUR = 3600 * 1000;

// The script with fakes for Gmail, the store, the sheet and the clock.
// `inbox` is the message ids each source finds, `messages` the emails by id and
// `ticks` the successive answers of the clock.
function script({
  messages = {}, inbox = { PedidosYa: Object.keys(messages) },
  free = true, ticks = [0], triggers = [], saved = { FILE_ID: 'file' },
} = {}) {
  const steps = [];
  const entries = [];
  const logs = [];
  const searches = [];
  const lock = { waited: null, released: 0 };
  const scheduled = [];
  const deleted = [];
  const log = (level) => (text) => logs.push([level, text]);
  const gas = load({
    saved,
    globals: {
      console: { log: log('log'), warn: log('warn'), error: log('error') },
      LockService: {
        getScriptLock: () => ({
          tryLock: (ms) => { lock.waited = ms; return free; },
          releaseLock: () => { lock.released++; },
        }),
      },
      SpreadsheetApp: { openById: (id) => ({ id }) },
      GmailApp: { getMessageById: (id) => messages[id] },
      Session: { getScriptTimeZone: () => 'Zone' },
      Utilities: {
        formatDate: (date, zone, format) =>
          `${zone} ${format} ${date.getUTCDate()}`,
      },
      ScriptApp: {
        getProjectTriggers: () => triggers,
        deleteTrigger: (trigger) => deleted.push(trigger),
        newTrigger: (handler) => ({
          timeBased: () => ({
            everyHours: (hours) => ({
              create: () => scheduled.push([handler, hours]),
            }),
          }),
        }),
      },
    },
  });
  const context = gas.run('globalThis');
  Object.assign(context, {
    clock: () => (ticks.length > 1 ? ticks.shift() : ticks[0]),
    labelId: () => { steps.push('labelId'); return 'label'; },
    loadSettings: () => steps.push('settings'),
    findMessageIds: (source, since) => {
      searches.push([source.name, since]);
      return inbox[source.name] || [];
    },
    messageHeaders: (id) => ({
      from: messages[id].getFrom(), subject: messages[id].getSubject(),
    }),
    saveRows: (list) => { steps.push('save'); entries.push(...list); },
    markMessages: (ids, label, unpaid) =>
      steps.push(`mark ${ids.join()} ${label} unpaid ${unpaid.join()}`),
    saveConfig: () => steps.push('config'),
    saveMonthRates: () => steps.push('rates'),
    exportSheet: (spreadsheet) => steps.push(`export ${spreadsheet.id}`),
  });
  gas.run('Date.now = () => clock()');
  return {
    gas, steps, entries, logs, searches, lock, scheduled, deleted,
    call: (name) => gas.run(`${name}()`),
  };
}

const runWith = (options) => {
  const fake = script(options);
  fake.call('run');
  return fake;
};

const dryRunWith = (options) => {
  const fake = script(options);
  fake.call('dryRun');
  return { ...fake, lines: fake.logs.map(([, text]) => text) };
};

const unreadable = (extra = {}) =>
  order('Shop', 500, 0, { body: 'nothing *here*', ...extra });

// An email from a sender no source knows
const stranger = (subject, body = 'Total $ 700', from = 'Kiosk <a@b.com>') =>
  email({ from, subject, body });

const statement = () => email({
  from: 'Santander <info@santander.com.ar>',
  subject: 'Resumen Visa',
  body: 'Total a pagar $ 5.000,00 USD 10 Vencimiento 05/02/2026',
});

describe('install', () => {
  it('replaces only the triggers of run()', () => {
    const own = { getHandlerFunction: () => 'run' };
    const other = { getHandlerFunction: () => 'another' };
    const fake = script({ triggers: [own, other] });
    fake.call('install');
    expect(fake.deleted).toEqual([own]);
    expect(fake.scheduled).toEqual([['run', 1]]);
    expect(fake.steps).toEqual(['labelId']);
  });

  it('fails without a spreadsheet, before touching the triggers', () => {
    const fake = script({ saved: {} });
    expect(() => fake.call('install'))
      .toThrow('Missing FILE_ID in Script Properties.');
    expect(fake.scheduled).toEqual([]);
  });
});

describe('run', () => {
  it('saves the rows before labeling, then exports', () => {
    const { steps, entries, lock, logs } = runWith({
      messages: { m1: order('Shop', 500) },
    });
    expect(steps).toEqual([
      'labelId', 'settings', 'save', 'mark m1 label unpaid ', 'config',
      'rates', 'export file',
    ]);
    expect(entries.map(({ id, row }) => [id, row.ars]))
      .toEqual([['m1-0', 500]]);
    expect(lock).toEqual({ waited: 1000, released: 1 });
    expect(logs).toEqual([]);
  });

  it('keeps an email with a row still to pay apart', () => {
    const { steps, entries } = runWith({
      messages: { m1: statement(), m2: order('Shop', 500) },
      inbox: { Santander: ['m1'], PedidosYa: ['m2'] },
    });
    expect(steps.find((step) => step.startsWith('mark')))
      .toMatch(/ unpaid m1$/);
    expect(entries.map(({ id }) => id).sort())
      .toEqual(['m1-0', 'm1-1', 'm2-0']);
  });

  it('labels an unreadable email, logs why and saves no row', () => {
    const { steps, entries, logs } = runWith({
      messages: { m1: unreadable() },
    });
    expect(entries).toHaveLength(0);
    expect(steps).toContain('mark m1 label unpaid ');
    expect(logs).toEqual([['error',
      'PedidosYa "✅ ¡Ya confirmamos tu pedido!": no amount found']]);
  });

  it('sends an email the parser fails on to review', () => {
    const broken = order('Shop', 500);
    broken.getPlainBody = () => { throw new Error('boom'); };
    const { logs, steps } = runWith({ messages: { m1: broken } });
    expect(logs).toEqual([['error',
      'PedidosYa "✅ ¡Ya confirmamos tu pedido!": Error: boom']]);
    expect(steps).toContain('mark m1 label unpaid ');
  });

  it('does nothing while another run holds the lock', () => {
    const { steps, lock } = runWith({ free: false });
    expect(steps).toEqual([]);
    expect(lock.released).toBe(0);
  });

  it('releases the lock when it fails', () => {
    const fake = script({ saved: {} });
    expect(() => fake.call('run')).toThrow('Missing FILE_ID');
    expect(fake.lock.released).toBe(1);
  });

  it('keeps scanning up to the end of the time budget', () => {
    const { entries } = runWith({
      messages: { m1: order('Shop', 500) },
      ticks: [0, 4 * 60 * 1000],
    });
    expect(entries).toHaveLength(1);
  });

  it('stops past the time budget and warns', () => {
    const { steps, entries, logs, searches } = runWith({
      messages: { m1: order('Shop', 500), m2: order('Cafe', 200) },
      ticks: [0, 1, 4 * 60 * 1000 + 1, 0],
    });
    expect(entries.map(({ id }) => id)).toEqual(['m1-0']);
    expect(steps).toContain('mark m1 label unpaid ');
    expect(logs).toEqual([['warn',
      'Time budget reached after 1 emails: run() again to continue.']]);
    expect(searches.at(-1)[0]).toBe('PedidosYa');
  });
});

describe('scanMessages', () => {
  it('skips labeled emails and searches any sender last', () => {
    const { searches } = runWith();
    expect(searches.every(([, since]) => since === null)).toBe(true);
    expect(searches.at(-1)[0]).toBe('Otros pagos');
  });

  it('handles an email found by two sources once', () => {
    const { entries } = runWith({
      messages: { m1: order('Shop', 500) },
      inbox: { PedidosYa: ['m1', 'm1'], 'Otros pagos': ['m1'] },
    });
    expect(entries).toHaveLength(1);
  });

  it('takes a payment confirmation from an unknown sender', () => {
    const { entries } = runWith({
      messages: { m1: stranger('Comprobante de pago') },
      inbox: { 'Otros pagos': ['m1'] },
    });
    expect(entries.map(({ row }) => [row.detail, row.ars]))
      .toEqual([['Kiosk', 700]]);
  });

  it('leaves a known sender out of the any sender search', () => {
    const receipt = stranger('Comprobante de pago', 'Total $ 700',
      'PedidosYa <confirmacion@pedidosya.com>');
    const { entries, steps } = runWith({
      messages: { m1: receipt },
      inbox: { 'Otros pagos': ['m1'] },
    });
    expect(entries).toHaveLength(0);
    expect(steps).toContain('mark  label unpaid ');
  });

  it('lists a known sender email that no subject matched', () => {
    const { lines } = dryRunWith({
      messages: { m1: stranger('Newsletter') },
      inbox: { PedidosYa: ['m1'] },
    });
    expect(lines).toEqual([
      "IGNORED  PedidosYa – Newsletter\n         subject didn't match",
      '0 handled, 1 ignored.',
    ]);
  });

  it('does not list an unknown sender email that did not match', () => {
    const { lines } = dryRunWith({
      messages: { m1: stranger('Newsletter') },
      inbox: { 'Otros pagos': ['m1'] },
    });
    expect(lines).toEqual(['0 handled, 0 ignored.']);
  });

  it('drops an ignored email once another source takes it', () => {
    const { lines } = dryRunWith({
      messages: { m1: order('Shop', 500) },
      inbox: { Netflix: ['m1'], PedidosYa: ['m1'] },
    });
    expect(lines.at(-1)).toBe('1 handled, 0 ignored.');
  });

  it('leaves out an excluded subject', () => {
    const fake = script({ messages: { m1: order('Shop', 500) } });
    fake.gas.source('PedidosYa').excludeSubject = /confirmamos/;
    fake.call('run');
    expect(fake.entries).toHaveLength(0);
  });
});

describe('dryRun', () => {
  it('looks back DRY_RUN_HOURS and changes nothing', () => {
    const { searches, steps } = dryRunWith({ ticks: [100 * HOUR + 999] });
    expect(searches[0][1]).toBe(28 * 3600);
    expect(steps).toEqual(['settings']);
  });

  it('logs the row of a readable email', () => {
    const { lines } = dryRunWith({ messages: { m1: order('Shop', 500) } });
    expect(lines).toEqual([
      'OK       [Delivery] Zone dd/MM/yyyy 15 PedidosYa – '
        + '✅ ¡Ya confirmamos tu pedido!\n         $ 500 | Pagado',
      '1 handled, 0 ignored.',
    ]);
  });

  it('logs dollars, due dates and every row of an email', () => {
    const { lines } = dryRunWith({
      messages: { m1: statement() }, inbox: { Santander: ['m1'] },
    });
    expect(lines[0]).toMatch(/^OK {7}\[.+\n {9}\$ 5000 \| vence .+ 5 \| Pagar$/);
    expect(lines[1])
      .toBe('         $ 10000 | USD 10 | vence Zone dd/MM/yyyy 5 | Pagar');
  });

  it('logs the start of the cleaned body of an email to review', () => {
    const long = unreadable({ body: `*a*\n${'b'.repeat(4000)}` });
    const { lines } = dryRunWith({ messages: { m1: long } });
    const body = JSON.stringify(`a ${'b'.repeat(2998)}`);
    expect(lines[0]).toBe('REVIEW   [Delivery] Zone dd/MM/yyyy 15 PedidosYa – '
      + '✅ ¡Ya confirmamos tu pedido!\n         no amount found\n'
      + `         body: ${body}`);
  });

  it('logs why an email adds no row', () => {
    const fake = script({ messages: { m1: order('Shop', 500) } });
    fake.gas.source('PedidosYa').skipIf = /Subtotal/;
    fake.call('dryRun');
    expect(fake.logs[0][1]).toMatch(/^SKIP {5}\[.+\n {9}skipIf matched$/);
  });

  it('names the sender of an any sender email', () => {
    const { lines } = dryRunWith({
      messages: { m1: stranger('Comprobante de pago') },
      inbox: { 'Otros pagos': ['m1'] },
    });
    expect(lines[0]).toContain(' Otros pagos (Kiosk) – Comprobante de pago\n');
  });
});

describe('sources', () => {
  // The error of sources() after `edit` breaks Categories.js
  const broken = (edit) => () => {
    const gas = load();
    gas.run(edit);
    return gas.run('sources()');
  };
  const entry = (fields) => broken(`CATEGORIES.Delivery.entries.push(
    { name: 'New', subject: /a/, amount: /b/, status: 'Pagado', ${fields} })`);

  it('builds one source per sender, with the category defaults', () => {
    const gas = load();
    gas.run(`CATEGORIES.Tarjetas.entries.push('Plain')`);
    const plain = gas.source('Plain');
    expect([plain.from, plain.category]).toEqual(['Plain', 'Tarjetas']);
    expect(gas.run('sources()')).toBe(gas.run('sources()'));
    expect(gas.source('Cajero24').payment).toBe(true);
  });

  it('takes a complete entry that only has a dollar or items pattern', () => {
    expect(entry('amount: null, usd: /c/')).not.toThrow();
    expect(entry('amount: null, items: /c/g')).not.toThrow();
  });

  it.each([
    ["category: 'Nope', subject: null", 'missing subject pattern'],
    ["reroute: { category: 'Nope' }", 'unknown reroute category "Nope"'],
    ['subject: null', 'missing subject pattern'],
    ['amount: null', 'missing amount pattern'],
    ['items: /c/', 'items pattern needs the g flag'],
    ['status: null', 'missing status'],
    ['anySender: true', 'missing query'],
  ])('rejects an entry with %s', (fields, problem) => {
    expect(entry(fields)).toThrow(`Delivery / New: ${problem}.`);
  });

  it('rejects a payment entry with an unknown category', () => {
    expect(broken(`PAYMENTS.entries.push(
      { name: 'New', category: 'Nope', subject: /a/ })`))
      .toThrow('PAYMENTS / New: unknown category "Nope".');
  });

  it('rejects an unknown default category for payments', () => {
    expect(broken("PAYMENTS.category = 'Nope'"))
      .toThrow('PAYMENTS: unknown category "Nope".');
  });
});
