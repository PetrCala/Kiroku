/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The others' numbers on the live screen (docs/joined-sessions.md, 8.3): who has
 * a row and who shares the line of faces, by the screen's height and the number
 * of people alone, and what the card says of an old number, an ended session and
 * somebody whose session isn't to be seen. In what order they come is in
 * `useJoinedRows.test`.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, TextStyle, ViewStyle} from 'react-native';
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import LivePeopleCard from '@components/DrinkingSessionWindow/LivePeopleCard';
import type {JoinedRow, JoinedRows} from '@hooks/useJoinedRows';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import type {DrinkingSession, Preferences} from '@src/types/onyx';

const START = Date.UTC(2026, 11, 25, 19);
const SEEN_AT = START + 100 * 60 * 1000;
const FACTORS = {beer: 1, wine: 1.5, small_beer: 0.5, strong_shot: 1};
const PEOPLE = [
  'Jana Nová',
  'Kuba',
  'Petra',
  'Adam',
  'Terka',
  'Ondra',
  'Filip',
  'Eva',
];

// Times are in the account's timezone.
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
let mockJoinedRows: JoinedRows = {rows: []};
jest.mock('@hooks/useJoinedRows', () => ({
  __esModule: true,
  default: () => mockJoinedRows,
}));
let mockScreen = {windowHeight: 812, windowWidth: 375};
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockScreen,
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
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
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getTextColorStyle: (color: string) => ({color})}),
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
const mockOwnPreferences = {
  drinks_to_units: {beer: 1, wine: 1.5, small_beer: 0.5, strong_shot: 1},
  units_to_colors: {yellow: 5, orange: 10},
} as unknown as Preferences;
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockOwnPreferences,
}));
let mockUserDataList: Record<string, unknown> = {};
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUserDataList,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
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

const everybody = (count: number) =>
  PEOPLE.slice(0, count).map((name, index) => person(name, {beer: index + 1}));

type OpenOptions = Partial<Omit<JoinedRows, 'rows'>> & {
  height?: number;
  width?: number;
  theme?: ThemeColors;
  locale?: 'en' | 'cs_cz';
};
function open(
  rows: JoinedRow[],
  {
    height = 812,
    width = 375,
    theme = light,
    locale = 'en',
    ...age
  }: OpenOptions = {},
) {
  mockJoinedRows = {rows, ...age};
  mockScreen = {windowHeight: height, windowWidth: width};
  mockTheme = theme;
  mockStyles = createStyles(theme);
  mockLocale = locale;
  mockUserDataList = Object.fromEntries(
    rows.map(({userID}) => [
      userID,
      {
        preferences: {
          drinks_to_units: FACTORS,
          units_to_colors: {yellow: 5, orange: 10},
        },
      },
    ]),
  );
  return render(
    <LivePeopleCard
      session={session({beer: 4, strong_shot: 1})}
      joinedID="j1"
      totalUnits={5}
    />,
  );
}

const idsOf = (prefix: string) =>
  screen
    .queryAllByTestId(new RegExp(`^${prefix}`))
    .map(({props}) => (props.testID as string).replace(prefix, ''));
const rowIDs = () => idsOf('joined-live-row-');
const faceIDs = () => idsOf('joined-live-face-');
const row = (name: string) =>
  screen.getByTestId(`joined-live-row-${idOf(name)}`);
const faces = () => screen.getByTestId('joined-live-faces');
const button = () => screen.getByTestId('joined-live');
const label = () => button().props.accessibilityLabel as string;
const styleOf = (element: {props: unknown}): TextStyle & ViewStyle =>
  StyleSheet.flatten(
    (element.props as {style?: StyleProp<TextStyle & ViewStyle>}).style,
  );
const AS_OF = {asOf: SEEN_AT, statedAsOf: SEEN_AT};
const at = (time: number) => DateUtils.getLocalizedTime(time);

beforeEach(() => jest.clearAllMocks());

describe('who has a row and who is a face', () => {
  it.each([
    // [height, others, rows, faces]
    [812, 1, 1, 0],
    [812, 2, 2, 0],
    [812, 3, 3, 0],
    [812, 4, 2, 2],
    [667, 1, 1, 0],
    [667, 2, 0, 2],
    [667, 3, 0, 3],
    [568, 1, 1, 0],
    [568, 2, 0, 2],
  ])(
    'on a screen %i high, %i others are %i rows and %i faces',
    (height, others, rowCount, faceCount) => {
      open(everybody(others), {height});
      expect(rowIDs()).toHaveLength(rowCount);
      expect(faceIDs()).toHaveLength(faceCount);
      // In the order they came in, whoever had how much.
      expect([...rowIDs(), ...faceIDs()]).toEqual(
        PEOPLE.slice(0, others).map(idOf),
      );
    },
  );

  it('counts whoever does not fit in the line, and says them all', () => {
    open(everybody(8), {height: 568, width: 320});
    const shown = faceIDs();
    expect(shown.length).toBeLessThan(8);
    expect(faces()).toHaveTextContent(new RegExp(`\\+${8 - shown.length}$`));
    for (const name of PEOPLE) {
      expect(label()).toContain(name);
    }
  });

  it('is as high whatever anybody had', () => {
    const sameHeight = (before: JoinedRow[], after: JoinedRow[]) => {
      const {unmount} = open(before, {height: 667});
      const lines = [...rowIDs(), ...faceIDs()];
      unmount();
      open(after, {height: 667});
      expect([...rowIDs(), ...faceIDs()]).toEqual(lines);
      screen.unmount();
    };
    sameHeight(
      [person('Jana', {}), person('Kuba')],
      [person('Jana', {beer: 9, wine: 2}), person('Kuba', {beer: 1})],
    );
    sameHeight([person('Jana', {})], [person('Jana', {beer: 9, wine: 2})]);
  });

  it('names a few people beside their faces, and not many of them', () => {
    open(everybody(3), {height: 667});
    expect(faces()).toHaveTextContent('Jana1Kuba2Petra3');
    screen.unmount();
    open(everybody(4), {height: 667});
    expect(faces()).toHaveTextContent('1234');
  });
});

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
    open([person('Petra'), person('Adam', {})]);
    expect(row('Petra')).toHaveTextContent('PetraLive');
    expect(
      within(row('Petra')).queryByTestId('session-number-scale', HIDDEN),
    ).toBeNull();
    expect(label()).toContain('Petra, Live;');
    // Nothing drunk yet is a number.
    expect(row('Adam')).toHaveTextContent('AdamLive0');
  });

  it('waits for the factors, and never says 0 meanwhile', () => {
    const {rerender} = open([person('Jana', {beer: 3})]);
    mockUserDataList = {jana: {}};
    rerender(
      <LivePeopleCard session={session({})} joinedID="j1" totalUnits={0} />,
    );
    expect(row('Jana')).toHaveTextContent('JanaLive');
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
    open([person('Jana', DRINKS)], {...AS_OF, width: 320, locale: 'cs_cz'});
    expect(drinksOf('Jana')).toEqual(all.slice(0, 1));
    expect(heightOf('Jana')).toBe(height);
    // A screen reader has room for all of them.
    expect(label()).toContain('Malé pivo x4');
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
    open([jana, ended], AS_OF);
    expect(row('Jana')).toHaveTextContent(`Janaas of ${at(SEEN_AT)}33`);
    // An end stays one.
    expect(row('Kuba')).toHaveTextContent(`KubaEnded at ${at(SEEN_AT)}22`);
    expect(label()).toContain(`Jana, as of ${at(SEEN_AT)}, 3 units`);
    expect(label()).not.toContain('Live');
  });

  it('say it once at the end of the line, when nobody has a row', () => {
    open([jana, ended], {...AS_OF, height: 667});
    expect(faces()).toHaveTextContent(new RegExp(`as of ${at(SEEN_AT)}$`));
    screen.unmount();
    open(everybody(4), AS_OF);
    expect(faces()).toHaveTextContent('34');
  });

  it('say nothing when nobody knows from when they are', () => {
    const unknown = {asOf: null, statedAsOf: null};
    open([person('Jana'), ended], unknown);
    expect(row('Jana')).toHaveTextContent('Jana');
    expect(row('Kuba')).toHaveTextContent(`KubaEnded at ${at(SEEN_AT)}22`);
    expect(label()).toContain('; Jana; Kuba');
    screen.unmount();
    open([person('Jana'), person('Petra')], {...unknown, height: 667});
    expect(faces()).toHaveTextContent('JanaPetra');
  });

  it("leave the user's own as it is", () => {
    open([jana], AS_OF);
    const own = screen.getByTestId('session-total-units');
    expect(own).toHaveTextContent('5');
    expect(styleOf(own).color).toBe(light.text);
    expect(
      styleOf(screen.getAllByTestId('session-number-scale', HIDDEN)[0]).opacity,
    ).toBeUndefined();
  });
});

describe('for a screen reader', () => {
  it('is one button to everybody, beside the own number', () => {
    open([person('Jana', {beer: 3}), person('Kuba', {beer: 2})]);
    expect(label()).toBe(
      "See everybody's entries; Jana, Live, 3 units, Beer x3; Kuba, Live, 2 units, Beer x2",
    );
    // The own number and drinks lie outside it, to be read as ever.
    expect(within(button()).queryByTestId('session-total-units')).toBeNull();
    expect(
      screen.getByTestId('session-number-drink-beer').props.accessibilityLabel,
    ).toBe('Beer x4');
    fireEvent.press(button());
    expect(Navigation.navigate).toHaveBeenCalledWith('joined/j1');
  });
});

it('is in Czech too, with the right plural', () => {
  open(
    [
      person('Jana', {beer: 3}),
      person('Kuba', {beer: 2}, {isLive: false, endedAt: SEEN_AT}),
    ],
    {...AS_OF, locale: 'cs_cz'},
  );
  expect(screen.getByText('jednotek')).toBeTruthy();
  expect(row('Jana')).toHaveTextContent(`Jananaposledy ${at(SEEN_AT)}33`);
  expect(row('Kuba')).toHaveTextContent(`KubaKonec: ${at(SEEN_AT)}22`);
  expect(label()).toContain(`Jana, naposledy ${at(SEEN_AT)}, 3 jednotky`);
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
