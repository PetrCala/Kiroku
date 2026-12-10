/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's summary row: the units so far and the drinks by type
 * that make them up. What this pins down is that the counts come from the
 * session's entries (tombstones out, an entry's `count` in) and that only the
 * types the session holds are listed, in the user's own order.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import SessionSummaryRow, {
  countDrinksByType,
} from '@components/DrinkingSessionWindow/SessionSummaryRow';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

// The row only needs style values to pass along. Some of its styles are
// functions of a colour, so every key answers as both an object and a call.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol')
            ? undefined
            : () => ({}),
      },
    ),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({textSupporting: '#000000'}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="drink-icon" />};
});

// The profile hook reads the user's sessions from Onyx. A user with no
// history ranks by the population prior, which is all the order needs here.
jest.mock('@hooks/useDrinkProfile', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockUseDrinkProfile = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useDrinkProfile',
).default;

const UID = 'uid-A';
// 2023-11-14 20:00 UTC, so the Prague wall clock is 21:00.
const START = Date.UTC(2023, 10, 14, 20, 0, 0);

function drinkEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: START,
    ...overrides,
  };
}

function session(entries: Record<string, SessionEntry>): DrinkingSession {
  return {
    id: '-Nsession1',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    entries,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseDrinkProfile.mockReturnValue(buildDrinkProfile(undefined));
});

describe('countDrinksByType', () => {
  it("adds up each type's entries by their count and skips removed ones", () => {
    const counts = countDrinksByType(
      session({
        a: drinkEntry({key: 'beer'}),
        b: drinkEntry({key: 'beer', count: 2}),
        c: drinkEntry({key: 'wine'}),
        d: drinkEntry({key: 'strong_shot', deleted: true}),
      }),
    );

    expect(counts).toEqual({beer: 3, wine: 1});
  });

  it('is empty for a session with no drinks', () => {
    expect(countDrinksByType(session({}))).toEqual({});
  });
});

describe('SessionSummaryRow', () => {
  it('shows the units and one count per drink type the session holds', () => {
    render(
      <SessionSummaryRow
        session={session({
          a: drinkEntry({key: 'beer', count: 2}),
          b: drinkEntry({key: 'wine'}),
        })}
        totalUnits={3}
        unitsColor="#00ff00"
      />,
    );

    expect(screen.getByTestId('session-total-units')).toHaveTextContent('3');
    expect(screen.getByTestId('session-tally-beer')).toHaveTextContent('2');
    expect(screen.getByTestId('session-tally-wine')).toHaveTextContent('1');
    // No row of zeros: a type the session does not hold is not listed.
    expect(screen.queryByTestId('session-tally-cocktail')).toBeNull();
    expect(screen.getAllByTestId(/^session-tally-/)).toHaveLength(2);
  });

  it("lists the types in the user's own order, not the order they were logged in", () => {
    // Someone who drinks wine: every finished session is wine only.
    const wineSessions = Object.fromEntries(
      [1, 2, 3].map(day => [
        `past-${day}`,
        {
          ...session({
            w: drinkEntry({key: 'wine', ts: START - day * 86_400_000}),
          }),
          id: `past-${day}`,
          start_time: START - day * 86_400_000,
          end_time: START - day * 86_400_000,
          ongoing: false,
        },
      ]),
    );
    mockUseDrinkProfile.mockReturnValue(buildDrinkProfile(wineSessions));

    render(
      <SessionSummaryRow
        session={session({
          a: drinkEntry({key: 'beer', ts: START}),
          b: drinkEntry({key: 'wine', ts: START + 60_000}),
        })}
        totalUnits={2}
        unitsColor="#00ff00"
      />,
    );

    const order = screen
      .getAllByTestId(/^session-tally-/)
      .map(node => (node.props as {testID: string}).testID);
    expect(order).toEqual(['session-tally-wine', 'session-tally-beer']);
  });

  it('names each count for a screen reader', () => {
    render(
      <SessionSummaryRow
        session={session({a: drinkEntry({key: 'beer', count: 4})})}
        totalUnits={4}
        unitsColor="#00ff00"
      />,
    );

    expect(
      screen.getByLabelText(
        'drinks.beer liveSessionScreen.entryMultiplier:{"count":4}',
      ),
    ).toBeTruthy();
  });
});
