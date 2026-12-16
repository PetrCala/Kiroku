import omitHeldSession from '@libs/omitHeldSession';
import type {
  HeldSessionDelete,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

const held: HeldSessionDelete = {
  userID: 'me',
  sessionId: 's1',
  sessionName: 'Friday',
  runID: 'run',
};

const sessions = {
  me: {s1: {start_time: 1}, s2: {start_time: 2}},
  friend: {s1: {start_time: 3}},
} as unknown as UserDrinkingSessionsList;

describe('omitHeldSession', () => {
  it('leaves out the one session, and only from its owner', () => {
    expect(omitHeldSession(sessions, held)).toEqual({
      me: {s2: {start_time: 2}},
      friend: {s1: {start_time: 3}},
    });
    // What the store holds is left as it was: that's what an undo shows again.
    expect(Object.keys(sessions.me ?? {})).toEqual(['s1', 's2']);
  });

  it("keeps the owner's list when its last session goes", () => {
    // An absent list reads as "not loaded yet", an empty one as "none".
    const onlyOne = {
      me: {s1: {start_time: 1}},
    } as unknown as UserDrinkingSessionsList;
    expect(omitHeldSession(onlyOne, held)).toEqual({me: {}});
  });

  it('gives the same object back when there is nothing to leave out', () => {
    expect(omitHeldSession(sessions, undefined)).toBe(sessions);
    expect(omitHeldSession(sessions, {...held, sessionId: 's9'})).toBe(
      sessions,
    );
    expect(omitHeldSession(sessions, {...held, userID: 'nobody'})).toBe(
      sessions,
    );
    expect(omitHeldSession(undefined, held)).toBeUndefined();
  });
});
