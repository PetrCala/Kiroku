/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/no-require-imports, global-require -- jest mock factories require their deps lazily */

/**
 * The "Have a session code? Join with a code" line at the end of the friend
 * list. A code opens a shared session or people to join sessions with, so the
 * line must not exist while both are off.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import JoinSessionEntry from '@components/SharedSession/JoinSessionEntry';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';

type TextStub = React.ComponentType<{children?: React.ReactNode}>;

let mockSharedSessionsEnabled = false;
let mockJoinedSessionsEnabled = false;
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockSharedSessionsEnabled,
}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockJoinedSessionsEnabled,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({
  __esModule: true,
  Users: 'Users',
  ArrowRight: 'ArrowRight',
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {Text: TextStub};
  return {__esModule: true, default: Text};
});
const mockPressables: Array<{onPress: () => void}> = [];
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: (props: {
    onPress: () => void;
    children: React.ReactNode;
  }) => {
    mockPressables.push(props);
    return props.children;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockPressables.length = 0;
  mockSharedSessionsEnabled = false;
  mockJoinedSessionsEnabled = false;
});

describe('JoinSessionEntry', () => {
  it('renders nothing while shared and joined sessions are off', () => {
    expect(render(<JoinSessionEntry />).toJSON()).toBeNull();
    expect(mockPressables).toHaveLength(0);
  });

  it.each([
    ['shared', true, false],
    ['joined', false, true],
  ])(
    'shows the line and opens the code screen with %s sessions on',
    (_name, isSharedOn, isJoinedOn) => {
      mockSharedSessionsEnabled = isSharedOn;
      mockJoinedSessionsEnabled = isJoinedOn;
      const tree = JSON.stringify(render(<JoinSessionEntry />).toJSON());

      expect(tree).toContain('friendListScreen.haveSessionCode');
      expect(tree).toContain('friendListScreen.joinWithCode');
      mockPressables[0].onPress();
      expect(jest.mocked(Navigation.navigate)).toHaveBeenCalledWith(
        ROUTES.SHARED_SESSION_JOIN_CODE,
      );
    },
  );
});
