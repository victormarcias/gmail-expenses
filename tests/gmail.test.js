import { describe, expect, it } from 'vitest';
import { load } from './gas.js';

// The changes markMessages() asks Gmail for, with `archive` as the setting
function mark(ids, archive, unpaid) {
  const calls = [];
  const gas = load({
    files: ['Gmail'],
    globals: {
      Gmail: {
        Users: { Messages: { batchModify: (body) => calls.push(body) } },
      },
    },
  });
  gas.run('settings').archiveHandled = archive;
  gas.run('markMessages')(ids, 'label', unpaid);
  return JSON.parse(JSON.stringify(calls));
}

describe('markMessages', () => {
  it.each([
    [false, ['UNREAD']],
    [true, ['UNREAD', 'INBOX']],
  ])('with archiving %s removes %j', (archive, removeLabelIds) => {
    expect(mark(['m1'], archive))
      .toEqual([{ ids: ['m1'], addLabelIds: ['label'], removeLabelIds }]);
  });

  it('keeps unpaid bills in the inbox when archiving', () => {
    expect(mark(['m1', 'm2'], true, ['m2'])).toEqual([
      { ids: ['m1'], addLabelIds: ['label'],
        removeLabelIds: ['UNREAD', 'INBOX'] },
      { ids: ['m2'], addLabelIds: ['label'], removeLabelIds: ['UNREAD'] },
    ]);
  });

  it('asks nothing for no messages', () => {
    expect(mark([], true)).toEqual([]);
  });
});
