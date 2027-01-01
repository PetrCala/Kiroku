/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A release's notes line by line (docs/whats-new.md, 8.1): in the app's
 * language, without the lines whose feature is off, and with icons that a
 * screen reader doesn't read.
 */
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import React from 'react';
import ReleaseNotesItems from '@components/WhatsNew/ReleaseNotesItems';
import type {ReleaseNotes} from '@libs/WhatsNew';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type Locale from '@src/types/onyx/Locale';

const mockLocale: {current: Locale} = {current: 'en'};
const mockFlagsOff = new Set<string>();

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({preferredLocale: mockLocale.current}),
}));
jest.mock('@hooks/useFeatureFlagResolver', () => ({
  __esModule: true,
  default: () => (flag: string) => !mockFlagsOff.has(flag),
}));
jest.mock('@components/Icon', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({fill}: {fill: string}) => <View testID={`icon-${fill}`} />,
  };
});

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);

const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const notes: ReleaseNotes = {
  version: '1.0.8',
  date: '2027-01-15',
  opens: true,
  headline: {en: 'News', cs: 'Novinky'},
  items: [
    {icon: 'beer', text: {en: 'One', cs: 'Jedna'}},
    {icon: 'star', flag: 'NEW_STATISTICS', text: {en: 'Two', cs: 'Dva'}},
    {icon: 'users', text: {en: 'Three', cs: 'Tři'}},
  ],
};

const lines = () =>
  screen.getAllByText(/./).map(line => String(line.props.children));
const iconID = `icon-${theme.appColor}`;

beforeEach(() => {
  mockLocale.current = CONST.LOCALES.EN;
  mockFlagsOff.clear();
  mockOf('@hooks/useThemeStyles').mockReturnValue(createStyles(theme));
  mockOf('@hooks/useTheme').mockReturnValue(theme);
});

it('shows every line in order, each with an icon', () => {
  render(<ReleaseNotesItems notes={notes} />);

  expect(lines()).toEqual(['One', 'Two', 'Three']);
  expect(
    screen.getAllByTestId(iconID, {includeHiddenElements: true}),
  ).toHaveLength(3);
});

it("is in the app's language", () => {
  mockLocale.current = CONST.LOCALES.CS_CZ;
  render(<ReleaseNotesItems notes={notes} />);

  expect(lines()).toEqual(['Jedna', 'Dva', 'Tři']);
});

it('leaves out a line whose feature is off, icon and all', () => {
  mockFlagsOff.add('NEW_STATISTICS');
  render(<ReleaseNotesItems notes={notes} />);

  expect(lines()).toEqual(['One', 'Three']);
  expect(
    screen.getAllByTestId(iconID, {includeHiddenElements: true}),
  ).toHaveLength(2);
});

describe('the first lines, which have to be in view under a picture', () => {
  const firstLines = () => screen.getByTestId('release-notes-first-lines');
  const firstTexts = () =>
    within(firstLines())
      .getAllByText(/./)
      .map(line => String(line.props.children));
  const longNotes: ReleaseNotes = {
    ...notes,
    items: [
      ...notes.items,
      {icon: 'wine', text: {en: 'Four', cs: 'Čtyři'}},
      {icon: 'bell', text: {en: 'Five', cs: 'Pět'}},
    ],
  };

  it('are three, and the others come after them', () => {
    render(<ReleaseNotesItems notes={longNotes} />);

    expect(firstTexts()).toEqual(['One', 'Two', 'Three']);
    expect(lines()).toEqual(['One', 'Two', 'Three', 'Four', 'Five']);
  });

  it('are the first three that are shown', () => {
    mockFlagsOff.add('NEW_STATISTICS');
    render(<ReleaseNotesItems notes={longNotes} />);

    expect(firstTexts()).toEqual(['One', 'Three', 'Four']);
  });

  it('are as many as there are in short notes', () => {
    render(
      <ReleaseNotesItems notes={{...notes, items: notes.items.slice(0, 1)}} />,
    );

    expect(firstTexts()).toEqual(['One']);
  });

  it('say how high they came out', () => {
    const onFirstLinesLayout = jest.fn();
    render(
      <ReleaseNotesItems
        notes={longNotes}
        onFirstLinesLayout={onFirstLinesLayout}
      />,
    );
    const event = {nativeEvent: {layout: {height: 148}}};
    fireEvent(firstLines(), 'layout', event);

    expect(onFirstLinesLayout).toHaveBeenCalledWith(event);
  });
});

it('hides the icons from a screen reader', () => {
  render(<ReleaseNotesItems notes={notes} />);

  expect(screen.queryAllByTestId(iconID)).toHaveLength(0);
});
