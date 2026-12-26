/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * Who gets "Add friend" (docs/friend-suggestions.md, 5), for what a profile
 * can't show: it isn't drawn at all for somebody blocked, or before the user's
 * own data is in. The rest is in `ProfileScreenFriendRequest.test`.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import AddFriendButton from '@components/Social/AddFriendButton';
import * as Friends from '@userActions/Friends';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserData} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
let mockUser: Partial<UserData> = {};
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUser,
}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag === 'FRIEND_SUGGESTIONS',
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@userActions/Friends', () => ({
  sendFriendRequest: jest.fn(),
  clearFriendActionError: jest.fn(),
}));
jest.mock('@components/OfflineWithFeedback', () => ({
  __esModule: true,
  default: ({children}: {children?: ReactNode}) => children,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: unknown}>('react-native').Text,
}));
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <Text onPress={onPress}>{text}</Text>
    ),
  };
});

const ADD = 'friendSuggestions.addFriend';
const SENT = 'friendSuggestions.requestSent';

async function open(user: Record<string, unknown>) {
  mockUser = user;
  render(<AddFriendButton userID="ann" name="Ann" />);
  await act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  });
}

const refuse = (pendingAction: 'add' | 'delete') =>
  Onyx.set(ONYXKEYS.FRIENDS_METADATA, {
    ann: {pendingAction, errors: {'1': 'No'}},
  });

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});
beforeEach(async () => {
  jest.clearAllMocks();
  await Onyx.clear();
});

it('asks a stranger', async () => {
  await open({friends: {bob: true}});
  fireEvent.press(screen.getByText(ADD));
  expect(Friends.sendFriendRequest).toHaveBeenCalledWith('ann');
});

it.each([
  ['before the user’s own data is in', {}],
  ['for somebody blocked', {friends: {bob: true}, blocked: {ann: true}}],
  ['for a friend', {friends: {ann: true}}],
  ['for one who has asked first', {friend_requests: {ann: 'received'}}],
])('is nothing %s', async (_when, user) => {
  await open(user);
  expect(screen.toJSON()).toBeNull();
});

it('is back after a request that never got there', async () => {
  await refuse('add');
  await open({friend_requests: {ann: 'sent'}});
  expect(screen.getByText(ADD)).toBeTruthy();
});

it('isn’t back after a cancel that was refused', async () => {
  await refuse('delete');
  await open({friend_requests: {ann: 'sent'}});
  expect(screen.queryByText(ADD)).toBeNull();
  expect(screen.getByText(SENT)).toBeTruthy();
});
