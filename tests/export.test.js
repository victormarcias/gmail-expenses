import { describe, expect, it } from 'vitest';
import { load } from './gas.js';

// A sheet that records the values, notes and formulas written to it
function fakeSheet(name) {
  const log = { values: [], notes: [], formulas: [], cleared: 0 };
  const range = new Proxy({}, {
    get: (_, method) => (...args) => {
      if (method === 'getA1Notation') return 'A2:A3';
      if (method === 'setValues') log.values.push(args[0]);
      if (method === 'setNotes') log.notes.push(args[0]);
      if (method === 'setFormula') log.formulas.push(args[0]);
      return range;
    },
  });
  const sheet = {
    getName: () => name,
    getMaxRows: () => 100,
    getMaxColumns: () => 26,
    clear: () => { log.cleared++; },
    setFrozenRows() {},
    getRange: () => range,
  };
  return { sheet, log };
}

// The script with a fake spreadsheet of `sheets` and a store that answers
// `found` to every query
function script({ saved = {}, sheets = [], found = [] } = {}) {
  const queries = [];
  const created = [];
  const spreadsheet = {
    getSheetByName: (name) => (sheets.find(
      (s) => s.sheet.getName() === name) || {}).sheet || null,
    insertSheet: (name) => {
      const added = fakeSheet(name);
      created.push(added);
      return added.sheet;
    },
  };
  const props = { FILE_ID: 'file', ...saved };
  const gas = load({
    saved: props,
    files: ['Sheet', 'Firestore', 'Store'],
    globals: {
      SpreadsheetApp: { openById: () => spreadsheet },
      Session: { getScriptTimeZone: () => 'UTC' },
      Utilities: {
        formatDate: (date, zone, format) =>
          date.toISOString().slice(0, format.length),
      },
    },
  });
  gas.run('globalThis').findDocuments = (...query) => {
    queries.push(query);
    return found;
  };
  const headers = Array.from(gas.run('headers()'));
  const category = headers[2];
  return {
    gas, spreadsheet, queries, created, saved: props,
    headers, category,
  };
}

const day = (number) => new Date(Date.UTC(2026, 0, number, 12));

describe('cellValue', () => {
  const row = { category: 'Hogar', ars: 100.73, usd: 5.99 };

  it.each([['Hogar', 100], ['USD', 5], ['Salud', '']])(
    'the %s cell is %j', (header, value) => {
      expect(script().gas.run('cellValue')(row, header)).toBe(value);
    });

  it('leaves USD empty without an amount', () => {
    expect(script().gas.run('cellValue')({ usd: null }, 'USD')).toBe('');
  });
});

describe('writeTab', () => {
  it('rewrites the tab sorted by date, with notes and totals', () => {
    const tab = fakeSheet('2026-01');
    const { gas, spreadsheet, headers, category } =
      script({ sheets: [tab] });
    gas.run('writeTab')(spreadsheet, '2026-01', [
      { date: day(2), detail: 'b', category, ars: 2, note: 'n' },
      { date: day(1), detail: 'a', category, ars: 1 },
    ]);
    expect(tab.log.cleared).toBe(1);
    const [header, rows] = tab.log.values;
    expect(Array.from(header[0])).toEqual(headers);
    expect(Array.from(rows, (row) => row[1])).toEqual(['a', 'b']);
    expect(Array.from(tab.log.notes[0], (row) => row[2])).toEqual(['', 'n']);
    expect(tab.log.formulas[0]).toBe('=SUM(A2:A3)');
  });

  it('leaves only the header for a month without rows', () => {
    const { gas, spreadsheet, created } = script();
    gas.run('writeTab')(spreadsheet, '2026-01', []);
    expect(created[0].log.values).toHaveLength(1);
    expect(created[0].log.formulas).toHaveLength(0);
  });
});

describe('exportSheet', () => {
  it('writes each changed month once and remembers when', () => {
    const { gas, spreadsheet, created, saved } = script({
      found: [
        { month: '2026-01', date: day(1), detail: 'a' },
        { month: '2026-01', date: day(2), detail: 'b' },
      ],
    });
    gas.run('exportSheet')(spreadsheet);
    expect(created.map((s) => s.sheet.getName())).toEqual(['2026-01']);
    expect(Date.parse(saved.EXPORTED_AT)).toBeGreaterThan(0);
  });

  it('asks for changes since shortly before the last export', () => {
    const { gas, spreadsheet, queries, created } = script({
      saved: { EXPORTED_AT: '2026-01-15T12:00:00.000Z' },
    });
    gas.run('exportSheet')(spreadsheet);
    expect(queries[0][3].toISOString()).toBe('2026-01-15T11:55:00.000Z');
    expect(created).toHaveLength(0);
  });
});
