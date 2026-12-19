import { describe, expect, it } from 'vitest';
import { load, order } from './gas.js';

// run() over the invented `messages`, with fakes for Gmail and the store
function run(messages, { free = true } = {}) {
  const steps = [];
  const entries = [];
  const gas = load({
    saved: { FILE_ID: 'file' },
    globals: {
      LockService: {
        getScriptLock: () => ({ tryLock: () => free, releaseLock() {} }),
      },
      SpreadsheetApp: { openById: () => ({}) },
      GmailApp: { getMessageById: (id) => messages[id] },
    },
  });
  Object.assign(gas.run('globalThis'), {
    labelId: () => 'label',
    loadSettings: () => {},
    findMessageIds: (source) =>
      (source.name === 'PedidosYa' ? Object.keys(messages) : []),
    messageHeaders: (id) => ({
      from: messages[id].getFrom(), subject: messages[id].getSubject(),
    }),
    saveRows: (list) => { steps.push('save'); entries.push(...list); },
    markMessages: (ids) => steps.push(`label ${ids.join()}`),
    saveConfig: () => steps.push('config'),
    saveMonthRates: () => steps.push('rates'),
    exportSheet: () => steps.push('export'),
  });
  gas.run('run()');
  return { steps, entries };
}

describe('run', () => {
  it('saves the rows before labeling, then exports', () => {
    const { steps, entries } = run({ m1: order('Shop', 500) });
    expect(steps).toEqual([
      'save', 'label m1', 'config', 'rates', 'export',
    ]);
    expect(entries.map(({ id, row }) => [id, row.ars]))
      .toEqual([['m1-0', 500]]);
  });

  it('labels an unreadable email without saving a row', () => {
    const unreadable = order('Shop', 500, 0, { body: 'nothing here' });
    const { steps, entries } = run({ m1: unreadable });
    expect(entries).toHaveLength(0);
    expect(steps).toContain('label m1');
  });

  it('does nothing while another run holds the lock', () => {
    expect(run({}, { free: false }).steps).toHaveLength(0);
  });
});
