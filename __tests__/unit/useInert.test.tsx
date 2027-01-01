/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Keeping Tab out of what can't be used on the web (`useInert`), where it's used:
 * the picture on a big release's screen, and the morning recap's buttons while
 * they're out of sight.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import RecapFooter from '@components/MorningRecap/RecapFooter';
import WhatsNewPictureFrame from '@components/WhatsNew/WhatsNewPictureFrame';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';

jest.mock('@libs/getPlatform', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/WhatsNew/pictures', () => ({
  __esModule: true,
  default: {joinedNight: () => null},
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);

const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

/** Which views are out of reach, by testID, as a browser would have it. */
const inert = new Map<string | undefined, boolean>();

type Element = {props: {testID?: string}};
type WithAttributes = {
  toggleAttribute?: (this: Element, name: string, isOn: boolean) => void;
};
// A view in a test has no attributes, as on a phone. On the web it's an element.
const viewPrototype = (View as unknown as {prototype: WithAttributes})
  .prototype;

beforeEach(() => {
  inert.clear();
  mockOf('@hooks/useThemeStyles').mockReturnValue(createStyles(theme));
  mockOf('@libs/getPlatform').mockReturnValue(CONST.PLATFORM.WEB);
  viewPrototype.toggleAttribute = function toggleAttribute(name, isOn) {
    expect(name).toBe('inert');
    inert.set(this.props.testID, isOn);
  };
});

afterEach(() => {
  delete viewPrototype.toggleAttribute;
});

it("keeps Tab out of a big release's picture", () => {
  render(<WhatsNewPictureFrame picture="joinedNight" />);

  expect(inert.get('whats-new-picture')).toBe(true);
});

it("keeps Tab out of the recap's buttons while the night plays", () => {
  const view = render(<RecapFooter buttons={[]} isHidden />);
  expect(inert.get('recap-footer')).toBe(true);

  view.rerender(<RecapFooter buttons={[]} />);
  expect(inert.get('recap-footer')).toBe(false);

  view.rerender(<RecapFooter buttons={[]} isHidden />);
  expect(inert.get('recap-footer')).toBe(true);
});

it("keeps Tab out of the recap's buttons while it opens", () => {
  const view = render(<RecapFooter buttons={[]} isOpening />);
  expect(inert.get('recap-footer')).toBe(true);

  view.rerender(<RecapFooter buttons={[]} />);
  expect(inert.get('recap-footer')).toBe(false);
});

it('leaves a phone alone, which has no Tab', () => {
  mockOf('@libs/getPlatform').mockReturnValue(CONST.PLATFORM.IOS);
  render(<WhatsNewPictureFrame picture="joinedNight" />);
  render(<RecapFooter buttons={[]} isHidden />);

  expect(inert.size).toBe(0);
});
