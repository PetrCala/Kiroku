/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's summary row: the units so far and the drinks by type
 * that make them up. What this pins down is that the counts come from the
 * session's entries (tombstones out, an entry's `count` in), that only the
 * types the session holds are listed, in the user's own order, and that the
 * units can be read whatever the colours of the scale are.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {TextStyle, ViewStyle} from 'react-native';
import {render, screen} from '@testing-library/react-native';
import SessionSummaryRow, {
  countDrinksByType,
} from '@components/DrinkingSessionWindow/SessionSummaryRow';
import {getContrastRatio} from '@libs/Color';
import {convertUnitsToColors, getUnitsScaleStep} from '@libs/DataHandling';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import {PALETTES} from '@libs/SessionColorPalettes';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type {DrinkingSession, SessionColorPalette} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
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

const mockUseThemeStyles = jest.requireMock<{default: jest.Mock}>(
  '@hooks/useThemeStyles',
).default;

const createStyles = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index').default;
const lightTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const darkTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
).default;

/** Draws the row in the app's own styles for a theme. */
function applyTheme(theme: ThemeColors) {
  mockUseTheme.mockReturnValue(theme);
  mockUseThemeStyles.mockReturnValue(createStyles(theme));
}

const THRESHOLDS = {yellow: 2, orange: 4};

/** A number of units on each step of the scale, lowest first. */
const UNITS_BY_STEP = [0, 1.5, 4, 12];

const STEPS = [0, 1, 2, 3];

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
  applyTheme(lightTheme);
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

/** The row as the session screen draws it for a number of units. */
function renderUnits(units: number, palette?: SessionColorPalette) {
  return render(
    <SessionSummaryRow
      session={session({})}
      totalUnits={units}
      unitsColor={convertUnitsToColors(units, THRESHOLDS, palette)}
      unitsStep={getUnitsScaleStep(units, THRESHOLDS)}
    />,
  );
}

function styleOf(testID: string): ViewStyle & TextStyle {
  const {style} = screen.getByTestId(testID).props as {
    style: ViewStyle & TextStyle;
  };
  return StyleSheet.flatten(style);
}

function segmentStyles(): ViewStyle[] {
  return STEPS.map(step => styleOf(`session-units-scale-${step}`));
}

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
        unitsStep={1}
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
        unitsStep={1}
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
  ])('the units in the %s theme', (_name, theme) => {
    beforeEach(() => applyTheme(theme));

    it.each(STEPS)('keep the figure in the text colour on step %d', step => {
      renderUnits(UNITS_BY_STEP[step]);

      const {color} = styleOf('session-total-units');
      expect(color).toBe(theme.text);
      expect(getContrastRatio(theme.text, theme.appBG)).toBeGreaterThan(7);
    });

    it.each(STEPS)(
      "fill the line up to step %d in that step's colour",
      step => {
        renderUnits(UNITS_BY_STEP[step]);

        const {green, yellow, orange, red} = PALETTES.classic;
        const color = [green, yellow, orange, red][step];
        expect(segmentStyles().map(style => style.backgroundColor)).toEqual(
          STEPS.map(segment => (segment <= step ? color : theme.cardBG)),
        );
      },
    );

    it('outline a filled segment so that it shows, and the rest in the border colour', () => {
      // The worst a user can pick: the screen's own background.
      renderUnits(1.5, {
        ...PALETTES.classic,
        yellow: theme.appBG,
      });

      const [first, second, ...rest] = segmentStyles();
      for (const filled of [first, second]) {
        expect(filled.backgroundColor).toBe(theme.appBG);
        expect(
          getContrastRatio(String(filled.borderColor), theme.appBG),
        ).toBeGreaterThanOrEqual(3);
      }
      expect(rest.map(style => style.borderColor)).toEqual([
        theme.border,
        theme.border,
      ]);
    });
  });

  it('tells the steps apart in a palette that repeats a colour', () => {
    const palette = {
      green: '#3366CC',
      yellow: '#3366CC',
      orange: '#3366CC',
      red: '#3366CC',
      black: '#000000',
    };

    const filled = UNITS_BY_STEP.map(units => {
      const view = renderUnits(units, palette);
      const count = segmentStyles().filter(
        style => style.backgroundColor === '#3366CC',
      ).length;
      view.unmount();
      return count;
    });

    expect(filled).toEqual([1, 2, 3, 4]);
  });

  // The line stands where a divider was, so the screen below must not move.
  it('gives the line the room of the divider it replaces', () => {
    const {pb2, borderBottom} = createStyles(lightTheme);
    renderUnits(0);

    const {marginTop} = styleOf('session-units-scale');
    const {height} = styleOf('session-units-scale-0');
    expect(Number(marginTop) + Number(height)).toBe(
      pb2.paddingBottom + borderBottom.borderBottomWidth,
    );
  });

  it('names each count for a screen reader', () => {
    render(
      <SessionSummaryRow
        session={session({a: drinkEntry({key: 'beer', count: 4})})}
        totalUnits={4}
        unitsColor="#00ff00"
        unitsStep={1}
      />,
    );

    expect(
      screen.getByLabelText(
        'drinks.beer liveSessionScreen.entryMultiplier:{"count":4}',
      ),
    ).toBeTruthy();
  });
});
