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
      .toEqual([['expenses/m1-0', '2999-02']]);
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
    expect(saved.map((d) => d.path)).toEqual(['expenses/a']);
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
    expect(saved.map((d) => d.path)).toEqual(['expenses/a', 'expenses/b']);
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

describe('duplicateKey', () => {
  const { gas } = store();

  it('joins sender, due day and total', () => {
    expect(gas.run('duplicateKey')('A', due, 5)).toBe('A|2999-02-10|5.00');
  });

  it.each([[null, 5], [due, 0]])('is null for %s and %s', (day, amount) => {
    expect(gas.run('duplicateKey')('A', day, amount)).toBeNull();
  });
});
