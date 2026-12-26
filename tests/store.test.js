import { describe, expect, it } from 'vitest';
import { load } from './gas.js';

// The script with an in-memory store in place of Firestore
function store(existing = []) {
  const saved = [];
  const queries = [];
  const gas = load({
    files: ['Sheet', 'Firestore', 'Store'],
    globals: {
      Session: { getScriptTimeZone: () => 'UTC' },
      Utilities: {
        formatDate: (date, zone, format) =>
          date.toISOString().slice(0, format.length),
      },
    },
  });
  gas.run('globalThis').findDocuments = (...query) => {
    queries.push(query);
    return existing;
  };
  gas.run('globalThis').saveDocuments = (documents) =>
    saved.push(...documents);
  return { gas, saved, queries };
}

const due = new Date('2999-02-10T12:00:00.000Z');
const bill = (extra = {}) => ({
  date: new Date('2026-01-15T12:00:00.000Z'),
  detail: 'Biller',
  category: 'Hogar',
  ars: 100,
  usd: null,
  due,
  status: 'Pagar',
  note: '',
  ...extra,
});

describe('expenseDocument', () => {
  it('builds a live document with empty optional fields', () => {
    const { gas } = store();
    const { path, data } = gas.run('expenseDocument')(
      'a', '2026-01', { detail: 'x', ars: 1 });
    expect(path).toBe('expenses/a');
    expect(data.month).toBe('2026-01');
    expect(data.usd).toBeNull();
    expect(data.due).toBeNull();
    expect(data.note).toBe('');
    expect(data.deleted).toBe(false);
  });
});

describe('saveRows', () => {
  it('saves each row in the month it is due', () => {
    const { gas, saved } = store();
    gas.run('saveRows')([{ id: 'm1-0', row: bill() }]);
    expect(saved.map((d) => [d.path, d.data.month]))
      .toEqual([['expenses/bill-2999-02-ars-100', '2999-02']]);
  });

  it('drops a bill already saved', () => {
    const { gas, saved } = store([bill()]);
    gas.run('saveRows')([{ id: 'm1-0', row: bill() }]);
    expect(saved).toHaveLength(0);
  });

  it('drops a bill repeated in the same run', () => {
    const { gas, saved } = store();
    gas.run('saveRows')(
      [{ id: 'a', row: bill() }, { id: 'b', row: bill() }]);
    expect(saved.map((d) => d.path)).toEqual(['expenses/bill-2999-02-ars-100']);
  });

  it.each([
    ['a paid bill', { status: 'Pagado', paidBy: 'w' }],
    ['a payment', { status: 'Pagado', due: null }],
  ])('drops a bill saved under another name as %s', (_, extra) => {
    const { gas, saved } = store(
      [bill({ id: 'old-0', detail: 'Other', ...extra })]);
    gas.run('saveRows')([{ id: 'm1-0', row: bill() }]);
    expect(saved).toHaveLength(0);
  });

  it('keeps the equal bills of one email', () => {
    const { gas, saved } = store();
    gas.run('saveRows')(
      [{ id: 'm1-0', row: bill() }, { id: 'm1-1', row: bill() }]);
    expect(saved.map((d) => d.path))
      .toEqual([
        'expenses/bill-2999-02-ars-100',
        'expenses/bill-2999-02-ars-100-2',
      ]);
  });

  it('drops a bill of an email saved by a failed run', () => {
    const { gas, saved } = store([bill({ id: 'm1-0' })]);
    gas.run('saveRows')([{ id: 'm1-0', row: bill() }]);
    expect(saved).toHaveLength(0);
  });

  it('drops a bill whose amount was edited after saving it', () => {
    const { gas, saved } = store(
      [bill({ id: 'bill-2999-02-ars-100', ars: 120 })]);
    gas.run('saveRows')([{ id: 'm1-0', row: bill() }]);
    expect(saved).toHaveLength(0);
  });

  it('keeps a bill and an equal purchase of one email', () => {
    const { gas, saved } = store();
    gas.run('saveRows')([
      { id: 'm1-0', row: bill({ due: null }) },
      { id: 'm1-1', row: bill({ due: new Date() }) },
    ]);
    const month = new Date().toISOString().slice(0, 7);
    expect(saved.map((d) => d.path))
      .toEqual(['expenses/m1-0', `expenses/bill-${month}-ars-100`]);
  });

  it('keeps a bill with another total', () => {
    const { gas, saved } = store([bill()]);
    gas.run('saveRows')([{ id: 'a', row: bill({ ars: 101 }) }]);
    expect(saved).toHaveLength(1);
  });

  it('ignores deleted rows when looking for duplicates', () => {
    const { gas, saved } = store([bill({ deleted: true })]);
    gas.run('saveRows')([{ id: 'a', row: bill() }]);
    expect(saved).toHaveLength(1);
  });

  it('keeps equal purchases without reading the month', () => {
    const { gas, saved, queries } = store();
    const purchase = bill({ due: null });
    gas.run('saveRows')(
      [{ id: 'a', row: purchase }, { id: 'b', row: purchase }]);
    expect(saved).toHaveLength(2);
    expect(queries).toHaveLength(0);
  });

  it('keeps a bill without a total', () => {
    const { gas, saved } = store();
    const empty = bill({ ars: 0 });
    gas.run('saveRows')([{ id: 'a', row: bill() }, { id: 'b', row: empty }]);
    expect(saved.map((d) => d.path))
      .toEqual(['expenses/bill-2999-02-ars-100', 'expenses/b']);
  });

  it('saves a bill due in a past month in the current one', () => {
    const { gas, saved } = store();
    gas.run('saveRows')(
      [{ id: 'a', row: bill({ due: new Date('2000-01-10T12:00:00Z') }) }]);
    expect(saved[0].data.month)
      .toBe(new Date().toISOString().slice(0, 7));
  });

  it('saves nothing for no rows', () => {
    const { gas, saved } = store();
    gas.run('saveRows')([]);
    expect(saved).toHaveLength(0);
  });
});

const payment = (extra = {}) => bill({
  detail: 'Biller SA',
  due: null,
  status: 'Pagado',
  payment: true,
  ...extra,
});
const stored = (extra = {}) => ({ ...bill(), id: 'old', ...extra });
const written = (saved) => saved.map(
  (d) => [d.path, d.data.status, d.data.paidBy]);
const pay = (existing, row = payment()) => {
  const { gas, saved } = store(existing);
  gas.run('saveRows')([{ id: 'p', row }]);
  return written(saved);
};
const added = [['expenses/p', 'Pagado', 'p']];
const settled = [['expenses/old', 'Pagado', 'p']];

describe('payments', () => {
  it('marks the matching bill as paid, with no new row', () => {
    expect(pay([stored()])).toEqual(settled);
  });

  it.each([
    ['name', { detail: 'Other' }],
    ['category', { category: 'Salud' }],
    ['name and category', { detail: 'Other', category: 'Salud' }],
  ])('settles a bill with another %s', (_, extra) => {
    expect(pay([stored(extra)])).toEqual(settled);
  });

  it('keeps the rest of the bill', () => {
    const { gas, saved } = store([stored()]);
    gas.run('saveRows')([{ id: 'p', row: payment() }]);
    expect([saved[0].data.detail, saved[0].data.ars, saved[0].data.due])
      .toEqual(['Biller', 100, due]);
  });

  it('adds no row for a bill already marked paid by hand', () => {
    expect(pay([stored({ status: 'Pagado' })])).toEqual(settled);
  });

  it('settles a bill of the same run', () => {
    const { gas, saved } = store();
    gas.run('saveRows')(
      [{ id: 'p', row: payment() }, { id: 'b', row: bill() }]);
    expect(written(saved)).toEqual(
      [['expenses/bill-2999-02-ars-100', 'Pagado', 'p']]);
  });

  it.each([
    ['another amount', { ars: 101 }],
    ['deleted', { deleted: true }],
    ['taken by another payment', { paidBy: 'q' }],
    ['a paid purchase', { status: 'Pagado', due: null }],
  ])('adds its own row when the saved one is %s', (_, extra) => {
    expect(pay([stored(extra)])).toEqual(added);
  });

  // The payee's own receipt of a purchase, saved this month
  const receipt = (extra = {}) => stored({
    status: 'Pagado',
    due: null,
    month: new Date().toISOString().slice(0, 7),
    ...extra,
  });

  it('adds no row for a purchase the payee already sent', () => {
    expect(pay([receipt()])).toEqual(settled);
  });

  it.each([
    ['another name', { detail: 'Other' }],
    ['another month', { month: '2000-01' }],
    ['another amount', { ars: 101 }],
  ])('adds its own row for a receipt of %s', (_, extra) => {
    expect(pay([receipt(extra)])).toEqual(added);
  });

  it('keeps two equal payments of one run', () => {
    const { gas, saved } = store();
    gas.run('saveRows')(
      [{ id: 'p', row: payment() }, { id: 'q', row: payment() }]);
    expect(saved.map((d) => d.path)).toEqual(['expenses/p', 'expenses/q']);
  });

  it('settles again after a failed run', () => {
    expect(pay([stored({ status: 'Pagado', paidBy: 'p' })])).toEqual(settled);
  });

  it('settles one bill per payment, the unpaid first', () => {
    const { gas, saved } = store(
      [stored({ id: 'hand', status: 'Pagado' }), stored()]);
    gas.run('saveRows')([{ id: 'p', row: payment() }]);
    expect(written(saved)).toEqual(settled);
  });

  it('matches a USD bill by its USD amount', () => {
    expect(pay([stored({ usd: 5, ars: 7000 })],
      payment({ usd: 5, ars: 7100 }))).toEqual(settled);
  });

  it('matches a bill saved with cents', () => {
    expect(pay([stored({ ars: 100.73 })])).toEqual(settled);
  });

  it('matches a USD bill saved with cents', () => {
    expect(pay([stored({ usd: 5.99, ars: 7000 })],
      payment({ usd: 5, ars: 7100 }))).toEqual(settled);
  });

  it('adds nothing when it only settles and no bill matches', () => {
    expect(pay([], payment({ settlesOnly: true }))).toEqual([]);
  });

  it('looks in the month and the ones around it', () => {
    const { gas, queries } = store();
    gas.run('saveRows')([{ id: 'p', row: payment() }]);
    const months = queries.map((query) => query[3]);
    expect(months).toEqual(Array.from(gas.run('nearMonths')(
      new Date().toISOString().slice(0, 7))));
  });

  it('gets the months around a year change', () => {
    const { gas } = store();
    expect(Array.from(gas.run('nearMonths')('2026-12')))
      .toEqual(['2026-11', '2026-12', '2027-01']);
  });
});

describe('loadSettings', () => {
  const load = (saved) => {
    const { gas } = store();
    gas.run('globalThis').getDocument = (path) =>
      (path === 'meta/settings' ? saved : null);
    gas.run('loadSettings')();
    return { ...gas.run('settings') };
  };

  it('takes the values set in the app', () => {
    const saved = { adjustedReceiptMinutes: 0, archiveHandled: true };
    expect(load(saved)).toEqual(saved);
  });

  it('keeps the default of a value not set', () => {
    expect(load({ archiveHandled: true }))
      .toEqual({ adjustedReceiptMinutes: 15, archiveHandled: true });
  });

  it('keeps the defaults with no settings', () => {
    expect(load(null))
      .toEqual({ adjustedReceiptMinutes: 15, archiveHandled: false });
  });
});

describe('billKey', () => {
  const { gas } = store();

  it.each([
    ['bill-2026-01-ars-100', 'pesos', {}, 1],
    ['bill-2026-01-ars-100', 'cents', { ars: 100.73 }, 1],
    ['bill-2026-01-ars-100', 'another name', { detail: 'Other' }, 1],
    ['bill-2026-01-usd-5', 'USD', { usd: 5, ars: 7000 }, 1],
    ['bill-2026-01-ars-100-2', 'a second equal bill', {}, 2],
  ])('is %s for %s', (key, _, extra, number) => {
    expect(gas.run('billKey')('2026-01', bill(extra), number)).toBe(key);
  });
});

describe('isSameExpense', () => {
  const { gas } = store();
  const row = { detail: 'Biller', category: 'Hogar', ars: 5, usd: null };

  it.each([
    [true, 'an equal row', {}],
    [true, 'another name', { detail: 'Other' }],
    [true, 'other cents', { ars: 5.73 }],
    [true, 'another category', { category: 'Salud' }],
    [false, 'another total', { ars: 6 }],
    [false, 'another currency', { ars: 5000, usd: 5 }],
  ])('is %s for %s', (expected, _, extra) => {
    expect(gas.run('isSameExpense')(row, { ...row, ...extra }))
      .toBe(expected);
  });

  it('is false for rows without a total', () => {
    const empty = { ...row, ars: 0 };
    expect(gas.run('isSameExpense')(empty, empty)).toBe(false);
  });
});

describe('saveMonthRates', () => {
  // The store with `saved` as meta/rates and `rateOf` as the history, on a
  // two-month window
  const run = (saved, rateOf = () => 1000) => {
    const { gas, saved: documents } = store();
    const asked = [];
    Object.assign(gas.run('globalThis'), {
      getDocument: () => saved,
      firstDayRate: (month) => { asked.push(month); return rateOf(month); },
    });
    gas.run('saveMonthRates')(new Date('2026-01-15T12:00:00.000Z'));
    const data = documents.map((d) => [d.path, d.data.type,
      { ...d.data.months }]);
    return { asked, data };
  };
  const months = (count) => Array.from({ length: count },
    (_, back) => new Date(Date.UTC(2026, -back, 15)).toISOString()
      .slice(0, 7));
  const full = Object.fromEntries(months(12).map((month) => [month, 5]));

  it('saves every month of the window, across the year', () => {
    const { asked, data } = run(null);
    expect(asked).toEqual(months(12));
    expect(data).toEqual([['meta/rates', 'cripto',
      Object.fromEntries(months(12).map((month) => [month, 1000]))]]);
  });

  it('fetches only the missing months', () => {
    const { '2026-01': _, ...rest } = full;
    const { asked, data } = run({ type: 'cripto', months: rest });
    expect(asked).toEqual(['2026-01']);
    expect(data[0][2]).toEqual({ ...full, '2026-01': 1000 });
  });

  it('writes nothing with every month saved', () => {
    const { asked, data } = run({ type: 'cripto', months: full });
    expect([asked, data]).toEqual([[], []]);
  });

  it('fetches again after a change of dollar', () => {
    const { asked } = run({ type: 'blue', months: full });
    expect(asked).toEqual(months(12));
  });

  it('writes nothing when no rate is there', () => {
    expect(run(null, () => null).data).toEqual([]);
  });
});
