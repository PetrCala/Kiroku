/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */

/**
 * Settings > About > What's new (docs/whats-new.md, 7): the newest versions
 * with their number, day, headline and the lines whose feature is on, and
 * nothing of it while `WHATS_NEW` is off.
 */
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import React from 'react';
import type {ReleaseNotes} from '@libs/WhatsNew';
import ReleaseNotesScreen from '@screens/Settings/ReleaseNotesScreen';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type Locale from '@src/types/onyx/Locale';

jest.mock('@libs/WhatsNew/notes', () => ({__esModule: true, default: []}));

const mockFlags: Record<string, boolean> = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
jest.mock('@hooks/useFeatureFlagResolver', () => ({
  __esModule: true,
  default: () => (flag: string) => !!mockFlags[flag],
}));
const mockLocale: {current: Locale} = {current: 'en'};
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string) => key,
    preferredLocale: mockLocale.current,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));

const mockGoBack = jest.fn();
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: (route?: string): unknown => mockGoBack(route)},
}));

type WrapperProps = {children: React.ReactNode; testID?: string};
jest.mock('@components/ScreenWrapper', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<WrapperProps>;
  };
  return {
    __esModule: true,
    default: ({children, testID}: WrapperProps) => (
      <View testID={testID}>{children}</View>
    ),
  };
});
jest.mock('@components/HeaderWithBackButton', () => {
  const {Pressable, Text} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: string}>;
  };
  return {
    __esModule: true,
    default: ({
      title,
      onBackButtonPress,
    }: {
      title: string;
      onBackButtonPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        testID="back"
        onPress={onBackButtonPress}>
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID: string}>;
  };
  return {__esModule: true, default: () => <View testID="not-found" />};
});

const {default: madeUpNotes} = jest.requireMock<{default: ReleaseNotes[]}>(
  '@libs/WhatsNew/notes',
);

/** Made-up notes, so the real ones can change without this test. */
const notesOf = (
  version: string,
  more: Partial<ReleaseNotes> = {},
): ReleaseNotes => ({
  version,
  date: '2026-12-29',
  opens: false,
  headline: {en: `News of ${version}`, cs: `Novinky ${version}`},
  items: [{icon: 'beer', text: {en: `Beer ${version}`, cs: `Pivo ${version}`}}],
  ...more,
});

const show = (...notes: ReleaseNotes[]) => {
  madeUpNotes.splice(0, madeUpNotes.length, ...notes);
  render(<ReleaseNotesScreen />);
};

/** What a heading says, top to bottom. */
const headings = () =>
  screen.getAllByRole('heading').map(node => String(node.props.children));

beforeEach(() => {
  mockFlags.WHATS_NEW = true;
  mockFlags.NEW_STATISTICS = true;
  mockLocale.current = CONST.LOCALES.EN;
  mockGoBack.mockClear();
});

it('is the not-found screen while the flag is off', () => {
  mockFlags.WHATS_NEW = false;
  show(notesOf('1.0.8'));

  expect(screen.getByTestId('not-found')).toBeTruthy();
  expect(screen.queryByText('News of 1.0.8')).toBeNull();
});

it('shows a version with its number, day, headline and lines', () => {
  show(notesOf('1.0.8'));

  const page = within(screen.getByTestId('ReleaseNotesScreen'));
  expect(page.getByText('whatsNew.title')).toBeTruthy();
  expect(page.getByText('1.0.8')).toBeTruthy();
  expect(page.getByText('29 December 2026')).toBeTruthy();
  expect(page.getByText('News of 1.0.8')).toBeTruthy();
  expect(page.getByText('Beer 1.0.8')).toBeTruthy();
  expect(screen.queryByTestId('not-found')).toBeNull();
});

it('is in Czech in a Czech app, the day too', () => {
  mockLocale.current = CONST.LOCALES.CS_CZ;
  show(notesOf('1.0.8'));

  expect(screen.getByText('29. prosince 2026')).toBeTruthy();
  expect(screen.getByText('Novinky 1.0.8')).toBeTruthy();
  expect(screen.getByText('Pivo 1.0.8')).toBeTruthy();
  expect(screen.queryByText('News of 1.0.8')).toBeNull();
});

it.each([
  ['2027-01-01', '1 January 2027'],
  ['2026-03-29', '29 March 2026'],
  ['2026-12-31', '31 December 2026'],
])('writes %s as %s', (date, label) => {
  show(notesOf('1.0.8', {date}));

  expect(screen.getByText(label)).toBeTruthy();
});

it('goes from the newest version down and stops at the limit', () => {
  const versions = Array.from(
    {length: CONST.WHATS_NEW.PAGE_LIMIT + 2},
    (_, index) => `1.0.${30 - index}`,
  );
  show(...versions.map(version => notesOf(version)));

  expect(CONST.WHATS_NEW.PAGE_LIMIT).toBe(12);
  expect(headings()).toEqual(
    versions.slice(0, 12).map(version => `News of ${version}`),
  );
  expect(screen.getByText('1.0.19')).toBeTruthy();
  expect(screen.queryByText('1.0.18')).toBeNull();
});

it('leaves out a line whose feature is off, and keeps the version', () => {
  mockFlags.NEW_STATISTICS = false;
  show(
    notesOf('1.0.9', {
      // The release's own flag holds back its screen, never its place here.
      flag: 'NEW_STATISTICS',
      items: [
        {icon: 'beer', text: {en: 'One', cs: 'Jedna'}},
        {
          icon: 'statistics',
          flag: 'NEW_STATISTICS',
          text: {en: 'Two', cs: 'Dva'},
        },
      ],
    }),
  );

  expect(headings()).toEqual(['News of 1.0.9']);
  expect(screen.getByText('One')).toBeTruthy();
  expect(screen.queryByText('Two')).toBeNull();
});

it('goes back to About when nothing is open below it', () => {
  show(notesOf('1.0.8'));
  fireEvent.press(screen.getByTestId('back'));

  expect(mockGoBack).toHaveBeenCalledWith(ROUTES.SETTINGS_ABOUT);
});
