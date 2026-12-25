/* eslint-disable @typescript-eslint/naming-convention -- the sessions have the server's names */

/** What the ads know about somebody's sessions. */
import getSessionFacts from '@libs/Plus/getSessionFacts';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 5, 15, 12).getTime();

const session = (id: string, change: Partial<DrinkingSession>) =>
  ({
    id,
    type: CONST.SESSION.TYPES.LIVE,
    start_time: NOW - 20 * DAY,
    end_time: NOW - 20 * DAY + 4 * HOUR,
    ongoing: false,
    ...change,
  }) as DrinkingSession;

const factsOf = (...sessions: DrinkingSession[]) =>
  getSessionFacts(
    Object.fromEntries(
      sessions.map(value => [value.id, value]),
    ) as DrinkingSessionList,
    NOW,
  );

describe('getSessionFacts', () => {
  it('has nothing to say about nobody', () => {
    expect(getSessionFacts({}, NOW)).toEqual({
      lastDrinkAt: undefined,
      finishedSessionCount: 0,
    });
  });

  it('takes the latest end, and counts the finished ones', () => {
    expect(
      factsOf(
        session('a', {end_time: NOW - 2 * DAY}),
        session('b', {end_time: NOW - 5 * DAY}),
        session('c', {ongoing: true, end_time: undefined}),
      ),
    ).toEqual({lastDrinkAt: NOW - 2 * DAY, finishedSessionCount: 2});
  });

  it('takes a drink that is later than the end', () => {
    const late = NOW - 3 * HOUR;
    expect(
      factsOf(
        session('a', {
          end_time: NOW - 9 * HOUR,
          drinks: {[NOW - 10 * HOUR]: {beer: 1}, [late]: {wine: 1}},
        }),
      ).lastDrinkAt,
    ).toBe(late);
  });

  it("isn't fooled by a session planned for later", () => {
    expect(
      factsOf(
        session('a', {end_time: NOW - 2 * HOUR}),
        session('b', {end_time: NOW + 5 * DAY}),
      ).lastDrinkAt,
    ).toBe(NOW - 2 * HOUR);
  });
});
