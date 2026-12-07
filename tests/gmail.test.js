import { describe, expect, it } from 'vitest';
import { load } from './gas.js';

// The changes markMessages() asks Gmail for, with `archive` as the setting
function mark(ids, archive) {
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
  gas.run('markMessages')(ids, 'label');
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

  it('asks nothing for no messages', () => {
    expect(mark([], true)).toEqual([]);
  });
});
