/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The line a friend's profile shows about hiding your data from them. It says
 * they cannot see it only once the server has accepted the change.
 */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import FriendPrivacyStatus from '@components/Social/FriendPrivacyStatus';

const FRIEND = 'friend-1';

const mockOffline = {current: false};
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockOffline.current}),
}));
const mockHidden = {current: false};
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => ({hidden_from: mockHidden.current ? {[FRIEND]: true} : {}}),
}));
// What PRIVACY_METADATA holds about this friend's hide setting and report.
const mockMetadata: {current: Record<string, unknown> | undefined} = {
  current: undefined,
};
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), METHOD: {MERGE: 'merge', SET: 'set'}},
  useOnyx: (_key: string, options: {selector: (data: unknown) => unknown}) => [
    options.selector(mockMetadata.current),
  ],
}));
jest.mock('@userActions/Privacy', () => ({
  __esModule: true,
  clearFriendHiddenError: jest.fn(),
}));
jest.mock('@userActions/Report', () => ({
  __esModule: true,
  clearReportError: jest.fn(),
}));
jest.mock('@components/ErrorMessageRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/OfflineWithFeedback', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {__esModule: true, default: Text};
});
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getIconFillColor: () => ''}),
}));

function renderStatus(
  hidden: boolean,
  pendingAction?: string,
  isFriend = true,
) {
  mockHidden.current = hidden;
  mockMetadata.current = pendingAction
    ? {hiddenFrom: {[FRIEND]: {pendingAction}}}
    : undefined;
  return render(<FriendPrivacyStatus friendId={FRIEND} isFriend={isFriend} />);
}

const HIDDEN = 'profileScreen.hiddenFromFriend';

beforeEach(() => {
  mockOffline.current = false;
});

it('says nothing while the server has not answered', () => {
  renderStatus(true, 'update');
  expect(screen.queryByText(HIDDEN)).toBeNull();
});

it('says the friend cannot see it once accepted', () => {
  renderStatus(true);
  expect(screen.getByText(HIDDEN)).toBeTruthy();
});

it('says nothing about somebody who is no longer a friend', () => {
  renderStatus(true, undefined, false);
  expect(screen.queryByText(HIDDEN)).toBeNull();
});

it('says the change waits for a connection while offline', () => {
  mockOffline.current = true;
  renderStatus(true, 'update');
  expect(screen.getByText('profileScreen.hideFromFriendPending')).toBeTruthy();
  expect(screen.queryByText(HIDDEN)).toBeNull();
});
