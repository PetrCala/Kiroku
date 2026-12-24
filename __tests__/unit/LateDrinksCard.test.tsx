/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Home's offer to keep the drinks a shared session no longer takes (Sessions
 * v2 W6b, RFC §6).
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import LateDrinksCard from '@components/LateDrinksCard';
import Navigation from '@libs/Navigation/Navigation';
import {discardLateDrinks, saveLateDrinks} from '@userActions/LateDrinks';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {SessionOpRejectionList} from '@src/types/onyx';

let mockRejections: SessionOpRejectionList | undefined;
let mockIsEnabled = true;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {...actual, __esModule: true, useOnyx: () => [mockRejections]};
});
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({icon: '#000000'}),
}));
jest.mock('@userActions/LateDrinks', () => ({
  discardLateDrinks: jest.fn(),
  saveLateDrinks: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, default: Text};
});
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, PressableWithFeedback: TouchableOpacity};
});
jest.mock('@components/Button', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({onPress, testID}: {onPress: () => void; testID?: string}) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
      />
    ),
  };
});
type ConfirmProps = {
  isVisible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};
let mockConfirm: ConfirmProps | undefined;
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ConfirmProps) => {
    mockConfirm = props;
    return null;
  },
}));

const lateDrink = (entryId: string, count: number, at: number) => ({
  sessionId: 's1',
  type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
  status: 422 as const,
  code: CONST.SHARED_SESSION.OP_ERROR_CODE.OUTSIDE_WINDOW,
  message: 'No',
  payload: {entryId, ts: at, key: 'beer', count, source: 'phone'},
  at,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockConfirm = undefined;
  mockIsEnabled = true;
  mockRejections = {op1: lateDrink('a', 1, 1000), op2: lateDrink('b', 2, 2000)};
});

describe('LateDrinksCard', () => {
  it('saves the drinks as a session of their own and opens it', async () => {
    jest.mocked(saveLateDrinks).mockResolvedValue('-Nnew');
    render(<LateDrinksCard />);
    expect(screen.getByText('lateDrinks.offer:{"count":3}')).toBeTruthy();
    fireEvent.press(screen.getByTestId('late-drinks-save'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(saveLateDrinks).toHaveBeenCalledWith(
      expect.objectContaining({sessionId: 's1', opIds: ['op1', 'op2']}),
    );
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('-Nnew'),
    );
  });

  it('stays where it is when nothing was saved', async () => {
    jest.mocked(saveLateDrinks).mockResolvedValue(undefined);
    render(<LateDrinksCard />);
    fireEvent.press(screen.getByTestId('late-drinks-save'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(Navigation.navigate).not.toHaveBeenCalled();
    expect(screen.getByTestId('late-drinks-card')).toBeTruthy();
  });

  it('asks before it lets the drinks go', () => {
    render(<LateDrinksCard />);
    expect(mockConfirm?.isVisible).toBe(false);
    fireEvent.press(screen.getByTestId('late-drinks-discard'));
    expect(mockConfirm?.isVisible).toBe(true);
    act(() => mockConfirm?.onCancel());
    expect(mockConfirm?.isVisible).toBe(false);
    expect(discardLateDrinks).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('late-drinks-discard'));
    act(() => mockConfirm?.onConfirm());
    expect(discardLateDrinks).toHaveBeenCalledWith(
      expect.objectContaining({opIds: ['op1', 'op2']}),
    );
  });

  it('shows nothing without late drinks, or with the flag off', () => {
    mockRejections = undefined;
    render(<LateDrinksCard />);
    expect(screen.queryByTestId('late-drinks-card')).toBeNull();
    screen.unmount();

    mockConfirm = undefined;
    mockIsEnabled = false;
    mockRejections = {op1: lateDrink('a', 1, 1000)};
    render(<LateDrinksCard />);
    expect(screen.toJSON()).toBeNull();
    expect(mockConfirm).toBeUndefined();
  });
});
