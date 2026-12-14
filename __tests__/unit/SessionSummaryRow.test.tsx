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
import {getContrastRatio} from '@libs/Color';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import {PALETTES} from '@libs/SessionColorPalettes';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

// The row only needs style values to pass along. Some of its styles are
// functions of a colour, so every key answers as both an object and a call.
// The two that say what the units figure is drawn in answer for real.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy<Record<string, unknown>>(
      {
        sessionSummaryUnits: (color: string) => ({color}),
        sessionSummaryUnitsFill: (color: string) => ({backgroundColor: color}),
      },
      {
        get: (target, key) => {
          if (typeof key === 'string' && key.startsWith('Symbol')) {
            return undefined;
          }
          return target[String(key)] ?? (() => ({}));
        },
      },
    ),
}));

jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getDerivedSwatchBorderStyle: () => ({})}),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: jest.fn(),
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

const mockUseTheme = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useTheme',
).default;

// The themes themselves, for the inks the figure can be drawn in.
type Theme = {textOnBrand: string; white: string; textSupporting: string};
const lightTheme = jest.requireActual<{default: Theme}>(
  '@styles/theme/themes/light',
).default;
const darkTheme = jest.requireActual<{default: Theme}>(
  '@styles/theme/themes/dark',
).default;

/** Every colour of every preset, and some a user could pick for themselves. */
const SCALE_COLORS = [
  ...Object.values(PALETTES).flatMap(palette => [
    palette.green,
    palette.yellow,
    palette.orange,
    palette.red,
  ]),
  '#FFFFFF',
  '#000000',
  '#0D1117',
  '#7F7F7F',
];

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
  mockUseTheme.mockReturnValue(lightTheme);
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

  describe.each([
    ['light', lightTheme],
    ['dark', darkTheme],
  ])('the units figure in the %s theme', (_name, theme) => {
    it.each(SCALE_COLORS)('reads on a scale colour of %s', unitsColor => {
      mockUseTheme.mockReturnValue(theme);
      render(
        <SessionSummaryRow
          session={session({})}
          totalUnits={7}
          unitsColor={unitsColor}
        />,
      );

      const {style: figure} = screen.getByTestId('session-total-units')
        .props as {style: {color: string}};
      const {style: fill} = screen.getByTestId('session-total-units-fill')
        .props as {style: Array<{backgroundColor?: string}>};
      const background = fill[0].backgroundColor ?? '';
      expect(background).toBe(unitsColor);
      expect(getContrastRatio(figure.color, background)).toBeGreaterThanOrEqual(
        3,
      );
    });
  });

  // The fill is the same colour in both themes, so the figure on it is too.
  it.each(SCALE_COLORS)('looks the same in both themes on %s', unitsColor => {
    const inks = [lightTheme, darkTheme].map(theme => {
      mockUseTheme.mockReturnValue(theme);
      const view = render(
        <SessionSummaryRow
          session={session({})}
          totalUnits={7}
          unitsColor={unitsColor}
        />,
      );
      const {style} = view.getByTestId('session-total-units').props as {
        style: {color: string};
      };
      view.unmount();
      return style.color;
    });

    expect(inks[0]).toBe(inks[1]);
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
