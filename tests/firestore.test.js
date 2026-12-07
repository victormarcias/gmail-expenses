import { describe, expect, it } from 'vitest';
import { load } from './gas.js';

const ROOT = 'projects/demo/databases/(default)/documents';

// The script with a fake Firestore that answers `body` with `code`
function firestore({ code = 200, body = {}, saved } = {}) {
  const calls = [];
  const gas = load({
    saved: saved || { FIREBASE_PROJECT_ID: 'demo' },
    files: ['Firestore'],
    globals: {
      ScriptApp: { getOAuthToken: () => 'token' },
      UrlFetchApp: {
        fetch: (url, options) => {
          calls.push({ url, options, body: JSON.parse(options.payload) });
          return {
            getResponseCode: () => code,
            getContentText: () => JSON.stringify(body),
          };
        },
      },
    },
  });
  return { gas, calls };
}

const plain = (value) => JSON.parse(JSON.stringify(value));

describe('documentsRoot', () => {
  it('names the project of Script Properties', () => {
    expect(firestore().gas.run('documentsRoot()')).toBe(ROOT);
  });

  it('fails without a project', () => {
    expect(() => firestore({ saved: {} }).gas.run('documentsRoot()'))
      .toThrow('Missing FIREBASE_PROJECT_ID');
  });
});

describe('firestorePost', () => {
  it('signs the request with the script token', () => {
    const { gas, calls } = firestore({ body: { done: 1 } });
    expect(plain(gas.run('firestorePost')('path', { a: 1 })))
      .toEqual({ done: 1 });
    expect(calls[0].url)
      .toBe('https://firestore.googleapis.com/v1/path');
    expect(calls[0].options.headers.Authorization).toBe('Bearer token');
    expect(calls[0].body).toEqual({ a: 1 });
  });

  it('throws on an error status', () => {
    const { gas } = firestore({ code: 403, body: 'denied' });
    expect(() => gas.run('firestorePost')('path', {}))
      .toThrow('Firestore 403: "denied"');
  });
});

describe('getDocument', () => {
  it('reads the document at the path', () => {
    const fields = { on: { booleanValue: true } };
    const { gas, calls } = firestore({ body: [{ found: { fields } }] });
    expect(plain(gas.run('getDocument')('meta/x'))).toEqual({ on: true });
    expect(calls[0].body).toEqual({ documents: [`${ROOT}/meta/x`] });
  });

  it('is null for a missing document', () => {
    const { gas } = firestore({ body: [{ missing: 'x' }] });
    expect(gas.run('getDocument')('meta/x')).toBeNull();
  });
});

describe('saveDocuments', () => {
  it('commits each document under its path', () => {
    const { gas, calls } = firestore();
    gas.run('saveDocuments')([{ path: 'expenses/a', data: { ars: 5 } }]);
    expect(calls[0].body.writes).toEqual([{
      update: {
        name: `${ROOT}/expenses/a`,
        fields: { ars: { doubleValue: 5 } },
      },
    }]);
  });

  it('splits commits of more than 500 writes', () => {
    const { gas, calls } = firestore();
    gas.run('saveDocuments')(Array.from({ length: 501 },
      (_, i) => ({ path: `expenses/${i}`, data: {} })));
    expect(calls.map((call) => call.body.writes.length)).toEqual([500, 1]);
  });

  it('sends nothing for no documents', () => {
    const { gas, calls } = firestore();
    gas.run('saveDocuments')([]);
    expect(calls).toHaveLength(0);
  });
});

describe('findDocuments', () => {
  it('returns each document with its id', () => {
    const { gas, calls } = firestore({
      body: [{
        document: {
          name: `${ROOT}/expenses/abc`,
          fields: { month: { stringValue: '2026-01' } },
        },
      }],
    });
    const found = gas.run('findDocuments')(
      'expenses', 'month', 'EQUAL', '2026-01');
    expect(plain(found)).toEqual([{ month: '2026-01', id: 'abc' }]);
    expect(calls[0].body.structuredQuery.where.fieldFilter.value)
      .toEqual({ stringValue: '2026-01' });
  });

  it('returns nothing for an empty result', () => {
    const { gas } = firestore({ body: [{ readTime: 'now' }] });
    expect(gas.run('findDocuments')('expenses', 'month', 'EQUAL', 'x'))
      .toHaveLength(0);
  });
});

describe('typed values', () => {
  const { gas } = firestore();
  const round = (value) => gas.run('fromValue')(gas.run('toValue')(value));

  it.each(['text', '', 0, -2.5, true, false, null])('keeps %j', (value) => {
    expect(round(value)).toBe(value);
  });

  it('turns undefined into null', () => {
    expect(round(undefined)).toBeNull();
  });

  it('keeps a date', () => {
    const date = new Date('2026-01-15T12:00:00.000Z');
    expect(round(date).toISOString()).toBe('2026-01-15T12:00:00.000Z');
  });

  it('keeps nested lists and maps', () => {
    expect(plain(round({ a: [1, { b: 'c' }], d: [] })))
      .toEqual({ a: [1, { b: 'c' }], d: [] });
  });

  it('reads integers, empty lists and empty maps', () => {
    const read = gas.run('fromValue');
    expect(read({ integerValue: '7' })).toBe(7);
    expect(read({ arrayValue: {} })).toHaveLength(0);
    expect(plain(read({ mapValue: {} }))).toEqual({});
  });
});
