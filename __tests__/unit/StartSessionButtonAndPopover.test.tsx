/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The Home plus menu. With shared sessions on it ends with "Join with a code",
 * which closes the menu and opens the code entry screen; with them off the
 * menu holds only the two session types.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import StartSessionButtonAndPopover from '@components/StartSessionButtonAndPopover';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';

type MenuItem = {
  text: string;
  label?: string;
  onSelected?: () => void;
};

let mockIsEnabled = true;
let mockMenuItems: MenuItem[] = [];

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {...actual, __esModule: true, useOnyx: () => [undefined]};
});
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 844}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, prop) =>
          prop === 'createMenuPositionSidebar' ? () => ({}) : {},
      },
    ),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid'}}}),
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/App', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@components/FloatingActionButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: ({menuItems}: {menuItems: MenuItem[]}) => {
    mockMenuItems = menuItems;
    return null;
  },
}));

describe('StartSessionButtonAndPopover', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsEnabled = true;
    mockMenuItems = [];
  });

  it('ends the menu with "Join with a code" while shared sessions are on', () => {
    render(<StartSessionButtonAndPopover />);
    const texts = mockMenuItems.map(item => item.text);
    expect(texts).toHaveLength(3);
    expect(texts.at(-1)).toBe('sharedSessionJoin.menuTitle');
    expect(mockMenuItems.at(0)?.label).toBe('startSession.startNewSession');
    expect(mockMenuItems.at(-1)?.label).toBe('sharedSessionJoin.title');
  });

  it('leaves the menu as it was while shared sessions are off', () => {
    mockIsEnabled = false;
    render(<StartSessionButtonAndPopover />);
    expect(mockMenuItems).toHaveLength(2);
    expect(mockMenuItems.map(item => item.text)).not.toContain(
      'sharedSessionJoin.menuTitle',
    );
  });

  it('opens the code entry screen when selected', () => {
    render(<StartSessionButtonAndPopover />);
    const join = mockMenuItems.at(-1);
    act(() => {
      join?.onSelected?.();
    });
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.SHARED_SESSION_JOIN_CODE,
    );
  });
});
