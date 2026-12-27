/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Somebody else's running number in one line: what the row says of them, of an
 * old number, of an ended session and of one that isn't to be seen, and what of
 * it a screen reader does. In what order the rows come is in
 * `useJoinedRows.test`.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, TextStyle, ViewStyle} from 'react-native';
import {render, screen, within} from '@testing-library/react-native';
import {
  describeLivePerson,
  getLivePeople,
  getShortNames,
} from '@components/DrinkingSessionWindow/livePeople';
import LivePersonRow from '@components/DrinkingSessionWindow/LivePersonRow';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {JoinedRow, JoinedRows} from '@hooks/useJoinedRows';
import DateUtils from '@libs/DateUtils';
import {translate as translateTo} from '@libs/Localize';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import type {DrinkingSession, UserDataList} from '@src/types/onyx';

const START = Date.UTC(2026, 11, 25, 19);
const SEEN_AT = START + 100 * 60 * 1000;
const FACTORS = {beer: 1, wine: 1.5, small_beer: 0.5, strong_shot: 1};
// Times are in the account's timezone.
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
let mockWindowWidth = 375;
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: mockWindowWidth}),
}));
let mockTheme: ThemeColors;
let mockStyles: ThemeStyles;
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => mockTheme,
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => mockStyles,
}));
// What it says is half of this, so the texts are the app's own.
let mockLocale: 'en' | 'cs_cz' = 'en';
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<{
    translate: (locale: string, key: string, params?: unknown) => string;
  }>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (key: string, params?: unknown) =>
        translate(mockLocale, key, params),
    }),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: dark} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const {default: light} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);
const HIDDEN = {includeHiddenElements: true};

const session = (drinks: Record<string, number>): DrinkingSession =>
  ({
    schema_version: 2,
    type: 'live',
    ongoing: true,
    start_time: START,
    timezone: 'Europe/Prague',
    entries: Object.fromEntries(
      Object.entries(drinks).map(([key, count], index) => [
        key,
        {ts: START + index + 1, key, count, source: 'phone'},
      ]),
    ),
  }) as unknown as DrinkingSession;

const idOf = (name: string) => name.split(' ')[0].toLowerCase();

/** Somebody still out who had this, or whose session isn't to be seen. */
function person(
  name: string,
  drinks?: Record<string, number>,
  extra: Partial<JoinedRow> = {},
): JoinedRow {
  const userID = idOf(name);
  return {
    userID,
    name,
    isLive: true,
    ...(drinks && {
      item: {
        ownerID: userID,
        sessionId: `${userID}s`,
        isOwn: false,
        session: session(drinks),
      },
    }),
    ...extra,
  };
}

type OpenOptions = Partial<Omit<JoinedRows, 'rows'>> & {
  width?: number;
  theme?: ThemeColors;
  locale?: 'en' | 'cs_cz';
};
/** Draws a row for each, and answers what a screen reader says of them. */
function open(
  rows: JoinedRow[],
  {
    width = 375,
    theme = light,
    locale = 'en',
    asOf,
    statedAsOf,
  }: OpenOptions = {},
): string[] {
  mockWindowWidth = width;
  mockTheme = theme;
  mockStyles = createStyles(theme);
  mockLocale = locale;
  const userDataList = Object.fromEntries(
    rows.map(({userID}) => [
      userID,
      {
        preferences: {
          drinks_to_units: FACTORS,
          units_to_colors: {yellow: 5, orange: 10},
        },
      },
    ]),
  ) as unknown as UserDataList;
  const people = getLivePeople(rows, userDataList, undefined);
  const names = getShortNames(rows.map(({name}) => name));
  render(
    <>
      {people.map((somebody, index) => (
        <LivePersonRow
          key={somebody.row.userID}
          person={somebody}
          name={names[index]}
          isOld={asOf !== undefined}
          statedAsOf={statedAsOf}
        />
      ))}
    </>,
  );
  return people.map(somebody =>
    describeLivePerson(somebody, statedAsOf, ((key: never, params: never) =>
      translateTo(locale, key, params)) as LocaleContextProps['translate']),
  );
}

const row = (name: string) =>
  screen.getByTestId(`joined-live-row-${idOf(name)}`);
const styleOf = (element: {props: unknown}): TextStyle & ViewStyle =>
  StyleSheet.flatten(
    (element.props as {style?: StyleProp<TextStyle & ViewStyle>}).style,
  );
const AS_OF = {asOf: SEEN_AT, statedAsOf: SEEN_AT};
const at = (time: number) => DateUtils.getLocalizedTime(time);

describe("somebody's line", () => {
  it('has their name, where they stand, what and how much they had', () => {
    open([person('Jana Nová', {beer: 3, wine: 1})]);
    expect(row('Jana')).toHaveTextContent('JanaLive314.5');
    expect(
      within(row('Jana')).getAllByTestId(/^session-number-block-\d+$/, HIDDEN),
    ).toHaveLength(4);
  });

  it('says when they ended, and keeps their number', () => {
    open([person('Kuba', {beer: 2}, {isLive: false, endedAt: SEEN_AT})]);
    expect(row('Kuba')).toHaveTextContent(`KubaEnded at ${at(SEEN_AT)}22`);
  });

  it('has a name and no number for a session that is not to be seen', () => {
    const [petra] = open([person('Petra'), person('Adam', {})]);
    expect(row('Petra')).toHaveTextContent('PetraLive');
    expect(
      within(row('Petra')).queryByTestId('session-number-scale', HIDDEN),
    ).toBeNull();
    expect(petra).toBe('Petra, Live');
    // Nothing drunk yet is a number.
    expect(row('Adam')).toHaveTextContent('AdamLive0');
  });
});

describe('the name, before the drinks', () => {
  const DRINKS = {beer: 3, wine: 2, strong_shot: 1, small_beer: 4};
  /** What somebody had, in the row's order: "432". */
  const drinksOf = (name: string) =>
    within(row(name))
      .getAllByTestId('joined-live-drink')
      .map(drink => within(drink).getByText(/\d/).props.children as number);
  const heightOf = (name: string) => styleOf(row(name)).height;

  it('gets the room of a kind when the age is said, in a row as high', () => {
    open([person('Jana', DRINKS)]);
    const all = drinksOf('Jana');
    const height = heightOf('Jana');
    expect(all).toHaveLength(3);
    screen.unmount();
    // Muted alone changes nothing in the row.
    open([person('Jana', DRINKS)], {asOf: SEEN_AT});
    expect(drinksOf('Jana')).toEqual(all);
    screen.unmount();
    open([person('Jana', DRINKS)], AS_OF);
    expect(drinksOf('Jana')).toEqual(all.slice(0, 2));
    expect(heightOf('Jana')).toBe(height);
    screen.unmount();
    const [said] = open([person('Jana', DRINKS)], {
      ...AS_OF,
      width: 320,
      locale: 'cs_cz',
    });
    expect(drinksOf('Jana')).toEqual(all.slice(0, 1));
    expect(heightOf('Jana')).toBe(height);
    // A screen reader has room for all of them.
    expect(said).toContain('Malé pivo x4');
  });

  it('keeps the end that tells two people apart', () => {
    open([
      person('Magdaléna Nováková', DRINKS),
      person('Kuba', DRINKS),
      {...person('Magdaléna Novotná', DRINKS), userID: 'other'},
    ]);
    expect(row('Magdaléna')).toHaveTextContent(/^Magdaléna Nová\.Live/);
    expect(drinksOf('Magdaléna').length).toBeLessThan(3);
    // Only where it's needed.
    expect(drinksOf('Kuba')).toHaveLength(3);
  });
});

describe('numbers that may be old', () => {
  const jana = person('Jana', {beer: 3});
  const ended = person('Kuba', {beer: 2}, {isLive: false, endedAt: SEEN_AT});

  it('are muted at once, and say so only when they have to', () => {
    open([jana], {asOf: SEEN_AT});
    expect(row('Jana')).toHaveTextContent('JanaLive33');
    const [, number] = within(row('Jana')).getAllByText('3');
    expect(styleOf(number).color).toBe(light.icon);
    expect(
      styleOf(within(row('Jana')).getByTestId('session-number-scale', HIDDEN))
        .opacity,
    ).toBeLessThan(1);
  });

  it('say from when they are in the place of "Live"', () => {
    const [said] = open([jana, ended], AS_OF);
    expect(row('Jana')).toHaveTextContent(`Janaas of ${at(SEEN_AT)}33`);
    // An end stays one.
    expect(row('Kuba')).toHaveTextContent(`KubaEnded at ${at(SEEN_AT)}22`);
    expect(said).toBe(`Jana, as of ${at(SEEN_AT)}, 3 units, Beer x3`);
  });

  it('say nothing when nobody knows from when they are', () => {
    const [said] = open([person('Jana'), ended], {
      asOf: null,
      statedAsOf: null,
    });
    expect(row('Jana')).toHaveTextContent('Jana');
    expect(row('Kuba')).toHaveTextContent(`KubaEnded at ${at(SEEN_AT)}22`);
    expect(said).toBe('Jana');
  });
});

it('is in Czech too, with the right plural', () => {
  const [said] = open(
    [
      person('Jana', {beer: 3}),
      person('Kuba', {beer: 2}, {isLive: false, endedAt: SEEN_AT}),
    ],
    {...AS_OF, locale: 'cs_cz'},
  );
  expect(row('Jana')).toHaveTextContent(`Jananaposledy ${at(SEEN_AT)}33`);
  expect(row('Kuba')).toHaveTextContent(`KubaKonec: ${at(SEEN_AT)}22`);
  expect(said).toBe(`Jana, naposledy ${at(SEEN_AT)}, 3 jednotky, Pivo x3`);
});

it("takes the theme's colours", () => {
  open([person('Jana', {beer: 3})], {theme: dark});
  const [, number] = within(row('Jana')).getAllByText('3');
  expect(styleOf(number).color).toBe(dark.text);
  screen.unmount();
  open([person('Jana', {beer: 3})], {theme: dark, ...AS_OF});
  const [, old] = within(row('Jana')).getAllByText('3');
  expect(styleOf(old).color).toBe(dark.icon);
});
