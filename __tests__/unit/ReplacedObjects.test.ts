/**
 * Onyx on iOS and Android stores an object that follows a `null` as it was in
 * that one update, so what the rest of a batch changes in it has to be in there
 * before Onyx gets the batch.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import {withChangesInReplacedObjects} from '@libs/ReplacedObjects';
import ONYXKEYS from '@src/ONYXKEYS';

const {USER_DATA_LIST, CACHED_DRINKING_SESSIONS, NETWORK} = ONYXKEYS;

function merge(value: unknown, key: OnyxKey = USER_DATA_LIST): OnyxUpdate {
  return {onyxMethod: Onyx.METHOD.MERGE, key, value} as OnyxUpdate;
}

const CLEAR = merge({me: {friends: null}});
const FILL = merge({
  me: {friends: {friendA: true, friendB: true}, role: 'user'},
});

describe('withChangesInReplacedObjects', () => {
  it('puts what comes after a replaced object into it', () => {
    expect(
      withChangesInReplacedObjects([
        CLEAR,
        FILL,
        merge({me: {friends: {friendA: null, friendC: true}}}),
        merge({me: {role: 'admin'}}),
      ]),
    ).toEqual([
      CLEAR,
      merge({me: {friends: {friendB: true, friendC: true}, role: 'admin'}}),
    ]);
  });

  it('puts an object replaced inside a replaced one in whole', () => {
    expect(
      withChangesInReplacedObjects([
        merge({me: null}),
        merge({me: {s1: {note: 'old', photos: {p: 1}}, s2: {note: 'b'}}}),
        merge({me: {s1: null}}),
        merge({me: {s1: {note: 'new'}}}),
      ]),
    ).toEqual([
      merge({me: null}),
      merge({me: {s1: {note: 'new'}, s2: {note: 'b'}}}),
    ]);
  });

  it.each([
    {name: 'removed', last: null},
    {name: 'overwritten', last: 'none'},
  ])('drops a replaced object that is $name after', ({last}) => {
    expect(
      withChangesInReplacedObjects([CLEAR, FILL, merge({me: {friends: last}})]),
    ).toEqual([CLEAR, merge({me: {friends: last, role: 'user'}})]);
  });

  it('takes out what the replacing object itself says is gone', () => {
    expect(
      withChangesInReplacedObjects([
        CLEAR,
        merge({me: {friends: {friendA: null, friendB: true}}}),
      ]),
    ).toEqual([CLEAR, merge({me: {friends: {friendB: true}}})]);
  });

  it('keeps a removal next to a replaced object, for what the device holds', () => {
    expect(
      withChangesInReplacedObjects([
        CLEAR,
        FILL,
        merge({me: {friends: {friendA: null}, blocked: {friendD: null}}}),
      ]),
    ).toEqual([
      CLEAR,
      merge({
        me: {friends: {friendB: true}, role: 'user', blocked: {friendD: null}},
      }),
    ]);
  });

  it('leaves other keys, and the order of the keys, alone', () => {
    const offline = merge({isOffline: true}, NETWORK);
    const online = merge({isOffline: false}, NETWORK);
    const sessions = merge({me: {s1: {note: 'a'}}}, CACHED_DRINKING_SESSIONS);

    expect(
      withChangesInReplacedObjects([
        offline,
        CLEAR,
        sessions,
        FILL,
        online,
        merge({me: {friends: {friendA: null}}}),
      ]),
    ).toEqual([
      offline,
      CLEAR,
      merge({me: {friends: {friendB: true}, role: 'user'}}),
      sessions,
      online,
    ]);
  });

  it.each([
    {name: 'only a replace', updates: [CLEAR, FILL]},
    {
      name: 'merges that replace nothing',
      updates: [FILL, merge({me: {friends: {friendA: null}}}), FILL],
    },
    {
      name: 'a key that is also set',
      updates: [
        CLEAR,
        FILL,
        {onyxMethod: Onyx.METHOD.SET, key: USER_DATA_LIST, value: {}},
        merge({me: {friends: {friendA: null}}}),
      ] as OnyxUpdate[],
    },
    {
      name: 'a key that is also set with others',
      updates: [
        CLEAR,
        FILL,
        {
          onyxMethod: Onyx.METHOD.MULTI_SET,
          key: '',
          value: {[USER_DATA_LIST]: {}},
        },
        merge({me: {friends: {friendA: null}}}),
      ] as unknown as OnyxUpdate[],
    },
    {name: 'a key that is removed', updates: [CLEAR, FILL, merge(null)]},
  ])('gives back $name as it came', ({updates}) => {
    expect(withChangesInReplacedObjects(updates)).toEqual(updates);
  });
});
