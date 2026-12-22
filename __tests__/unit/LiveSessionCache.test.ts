import * as LiveSessionCache from '@libs/LiveSessionCache';
import type {DrinkingSession} from '@src/types/onyx';

const SESSION_ID = '-Nlive';

/** Enough of a session to merge into. */
function session(overrides: Record<string, unknown> = {}): DrinkingSession {
  return {
    id: SESSION_ID,
    note: 'Hi',
    entries: {beer: {key: 'beer', count: 1, declined: true}},
    ...overrides,
  } as unknown as DrinkingSession;
}

beforeEach(() => LiveSessionCache.set(session()));

describe('LiveSessionCache.patch', () => {
  it('merges the way Onyx does: field by field, and a null removes', () => {
    LiveSessionCache.patch(SESSION_ID, {
      name: 'Friday',
      note: null,
      entries: {
        beer: {count: 2, declined: null},
        wine: {key: 'wine', count: 1, abv: null},
      },
    });
    expect(LiveSessionCache.get()).toEqual({
      id: SESSION_ID,
      name: 'Friday',
      entries: {
        beer: {key: 'beer', count: 2},
        wine: {key: 'wine', count: 1},
      },
    });
  });

  it('takes out a whole drink', () => {
    LiveSessionCache.patch(SESSION_ID, {entries: {beer: null}});
    expect(LiveSessionCache.get()?.entries).toEqual({});
  });

  it('leaves the copy someone has already read as it was', () => {
    const before = LiveSessionCache.get();
    LiveSessionCache.patch(SESSION_ID, {entries: {beer: {count: 2}}});
    expect(before).toEqual(session());
  });

  it('touches no other session, and starts none', () => {
    LiveSessionCache.patch('-Nother', {note: 'No'});
    expect(LiveSessionCache.get()).toEqual(session());
    LiveSessionCache.set(undefined);
    LiveSessionCache.patch(SESSION_ID, {note: 'No'});
    expect(LiveSessionCache.get()).toBeUndefined();
  });
});
