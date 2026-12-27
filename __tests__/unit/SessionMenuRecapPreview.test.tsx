/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * "Recap (test)" in the menu on a session: only on builds that don't come from
 * a store, and only for a session the morning recap could be about.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import SessionMenu from '@components/SessionMenu';
import Navigation from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import {buildNight, SATURDAY} from '../utils/morningRecapNights';

jest.mock('@userActions/SessionDelete', () => ({holdSessionDelete: jest.fn()}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
let mockEnvironment: string;
jest.mock('@hooks/useEnvironment', () => ({
  __esModule: true,
  default: () => ({environment: mockEnvironment}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Friday', day: 'Dec 11', units: '6 units'}),
}));
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
type MenuProps = {menuItems: Array<{text: string; onSelected: () => void}>};
let mockMenu: MenuProps | undefined;
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => {
    mockMenu = props;
    return null;
  },
}));

const TEST_ROW = 'morningRecap.test';
const {ADHOC, DEV, PROD, STAGING} = CONST.ENVIRONMENT;

function getRows(session: DrinkingSession): string[] {
  render(
    <SessionMenu
      sessionId="s1"
      session={session}
      isVisible
      onClose={jest.fn()}
    />,
  );
  return mockMenu?.menuItems.map(({text}) => text) ?? [];
}

const evening = buildNight({drinks: ['20:00 beer', '23:00 wine']}).night;

beforeEach(() => {
  jest.clearAllMocks();
  mockEnvironment = STAGING;
  mockMenu = undefined;
});

describe('"Recap (test)" in the session menu', () => {
  it.each([DEV, ADHOC, STAGING])('stands above Delete on %s', environment => {
    mockEnvironment = environment;
    expect(getRows(evening).slice(-2)).toEqual([
      TEST_ROW,
      'sessionMenu.delete',
    ]);
  });

  it('opens the recap of that session', () => {
    getRows(evening);
    act(() =>
      mockMenu?.menuItems.find(({text}) => text === TEST_ROW)?.onSelected(),
    );
    expect(Navigation.navigate).toHaveBeenCalledWith('recap/preview/s1');
  });

  it('is not in a build from a store', () => {
    mockEnvironment = PROD;
    expect(getRows(evening)).not.toContain(TEST_ROW);
  });

  it('is not there without drinks', () => {
    expect(getRows({...evening, entries: {}})).not.toContain(TEST_ROW);
  });

  it('is not there when the drinks span more than 16 hours', () => {
    const long = buildNight({
      drinks: ['12:00 beer', `${SATURDAY} 04:01 beer`],
    }).night;
    expect(getRows(long)).not.toContain(TEST_ROW);
  });
});
