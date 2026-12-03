import { describe, expect, it } from 'vitest';
import { load } from './gas.js';

// A range that accepts every format call and records what is written
function fakeRange(log) {
  const range = new Proxy({}, {
    get: (_, name) => (...args) => {
      if (name === 'getValues') return [log.headers];
      if (name === 'getValue') return 'TOTAL';
      if (name === 'getA1Notation') return 'A2:A3';
      if (name === 'setValues') log.written.push(args[0][0]);
      return range;
    },
  });
  return range;
}

// The script with a one-row tab ending in TOTAL, its writes and lock
function app({ saved = {}, free = true } = {}) {
  const log = { written: [], tabs: [], sorted: 0, flushed: 0, headers: [] };
  const sheet = {
    getLastRow: () => 3,
    getLastColumn: () => log.headers.length,
    insertRowBefore() {},
    deleteRow() {},
    setFrozenRows() {},
    getRange: () => fakeRange(log),
  };
  const rule = { requireValueInList: () => rule, build: () => null };
  const gas = load({
    saved: { FILE_ID: 'file', ...saved },
    files: ['Sheet', 'WebApp'],
    globals: {
      LockService: {
        getScriptLock: () => ({ tryLock: () => free, releaseLock() {} }),
      },
      SpreadsheetApp: {
        openById: () => ({
          getSheetByName: (name) => { log.tabs.push(name); return sheet; },
        }),
        flush: () => { log.flushed++; },
        newDataValidation: () => rule,
      },
      Session: { getScriptTimeZone: () => 'UTC' },
      Utilities: {
        formatDate: (date) => date.toISOString().slice(0, 7),
      },
    },
  });
  log.headers = Array.from(gas.run('headers()'));
  const category = gas.run('amountHeaders()')[0];
  const add = (id, date, amount = 50) =>
    gas.run('addExpense')(category, amount, ' Item ', id, date);
  // The rows written, without the TOTAL formulas and the header
  const rows = () => log.written.filter((row) => row[1] === 'Item');
  return { gas, log, add, rows, saved };
}

describe('addExpense', () => {
  it('writes one row and remembers its id', () => {
    const saved = {};
    const { add, rows, log } = app({ saved });
    expect(add('a', new Date().toISOString()).busy).toBe(false);
    expect(rows()).toHaveLength(1);
    expect(log.flushed).toBe(1);
  });

  it('ignores a row sent again', () => {
    const { add, rows } = app({ saved: { SENT_IDS: '["a"]' } });
    expect(add('a').busy).toBe(false);
    expect(rows()).toHaveLength(0);
  });

  it('writes a row without id or date, keeping no id', () => {
    const { add, rows, log } = app();
    add();
    expect(rows()).toHaveLength(1);
    expect(log.flushed).toBe(0);
  });

  it('writes a late row in the tab of the month it was entered', () => {
    const { add, rows, log } = app();
    add('a', '2026-01-15T12:00:00.000Z');
    expect(log.tabs).toEqual(['2026-01']);
    expect(rows()[0][0].toISOString()).toBe('2026-01-15T12:00:00.000Z');
  });

  it('writes nothing while the lock is taken', () => {
    const { add, rows } = app({ free: false });
    expect(add('a').busy).toBe(true);
    expect(rows()).toHaveLength(0);
  });

  it.each([0, -1, 1000001, 'x'])('rejects the amount %s', (amount) => {
    const { add } = app();
    expect(() => add('a', undefined, amount)).toThrow('Invalid amount');
  });

  it('rejects an unknown category', () => {
    const { gas } = app();
    expect(() => gas.run('addExpense')('Nope', 50))
      .toThrow('Unknown category');
  });
});

describe('deployVersion', () => {
  it('gives the version deploy.sh wrote', () => {
    const { gas } = app();
    gas.run('globalThis.DEPLOY_VERSION = 46');
    expect(gas.run('handle')({ action: 'config' }).version).toBe(46);
  });

  it('is null for code pushed without it', () => {
    expect(app().gas.run('deployVersion()')).toBeNull();
  });
});

describe('entryDate', () => {
  const entry = (value) => app().gas.run('entryDate')(value).getTime();

  it('keeps a past date', () => {
    expect(entry('2026-01-15T12:00:00.000Z'))
      .toBe(Date.UTC(2026, 0, 15, 12));
  });

  it.each([undefined, '', 'garbage', '2999-01-01T00:00:00.000Z'])(
    'falls back to now for %s', (value) => {
      const before = Date.now();
      expect(entry(value)).toBeGreaterThanOrEqual(before);
      expect(entry(value)).toBeLessThanOrEqual(Date.now());
    });
});

describe('sent ids', () => {
  it('keeps only the latest 20', () => {
    const saved = {};
    const { gas } = app({ saved });
    gas.run('saveSentIds')(Array.from({ length: 21 }, (_, i) => `${i}`));
    const ids = Array.from(gas.run('sentIds()'));
    expect(ids).toHaveLength(20);
    expect(ids[0]).toBe('1');
  });

  it('starts empty', () => {
    expect(app().gas.run('sentIds()')).toHaveLength(0);
  });
});
