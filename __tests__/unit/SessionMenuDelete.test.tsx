/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * "Delete session" in the menu on a session. A solo session goes at once, since
 * there is an undo. Deleting a shared one also takes the user's drinks away
 * from everyone else, so it says that and asks first, and the page about it
 * closes only on a yes.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import SessionMenu from '@components/SessionMenu';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@userActions/SessionDelete', () => ({holdSessionDelete: jest.fn()}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
let mockAreSharedSessionsOn = true;
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSharedSessionsOn,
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
type MenuProps = {menuItems: Array<{text: string; onSelected: () => void}>};
let mockMenu: MenuProps | undefined;
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => {
    mockMenu = props;
    return null;
  },
}));
type ConfirmProps = {
  isVisible: boolean;
  prompt: string;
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

const solo = {
  schema_version: 2,
  type: CONST.SESSION.TYPES.LIVE,
  start_time: 1,
  end_time: 2,
  timezone: 'Europe/Prague',
  entries: {},
} as unknown as DrinkingSession;
const shared: DrinkingSession = {...solo, shared: true};
// Joined with other people's: still all the user's own.
const joined: DrinkingSession = {...solo, joined_id: 'link'};

const onBeforeDelete = jest.fn();

function renderMenu(session: DrinkingSession) {
  render(
    <SessionMenu
      sessionId="s1"
      session={session}
      isVisible
      onClose={jest.fn()}
      onBeforeDelete={onBeforeDelete}
    />,
  );
}

const deleteItem = () =>
  mockMenu?.menuItems.find(({text}) => text === 'sessionMenu.delete');

beforeEach(() => {
  jest.clearAllMocks();
  mockAreSharedSessionsOn = true;
  mockMenu = undefined;
  mockConfirm = undefined;
});

describe('deleting from the session menu', () => {
  it('takes a solo session at once', () => {
    renderMenu(solo);
    act(() => deleteItem()?.onSelected());
    expect(onBeforeDelete).toHaveBeenCalledTimes(1);
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith('s1', solo);
  });

  it('takes one that is joined with others’ at once, like any other', () => {
    mockAreSharedSessionsOn = false;
    renderMenu(joined);
    act(() => deleteItem()?.onSelected());
    expect(mockConfirm?.isVisible ?? false).toBe(false);
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith('s1', joined);
  });

  it('asks about a shared one first, and does nothing on a no', () => {
    renderMenu(shared);
    act(() => deleteItem()?.onSelected());
    expect(mockConfirm).toMatchObject({
      isVisible: true,
      prompt: 'sharedSessionAdmin.deletePrompt',
    });
    act(() => mockConfirm?.onCancel());
    expect(mockConfirm?.isVisible).toBe(false);
    expect(onBeforeDelete).not.toHaveBeenCalled();
    expect(SessionDelete.holdSessionDelete).not.toHaveBeenCalled();
  });

  it('deletes the user’s copy of it on a yes', () => {
    renderMenu(shared);
    act(() => deleteItem()?.onSelected());
    act(() => mockConfirm?.onConfirm());
    expect(onBeforeDelete).toHaveBeenCalledTimes(1);
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith('s1', shared);
  });

  it('is not there for a shared one while shared sessions are off', () => {
    mockAreSharedSessionsOn = false;
    renderMenu(shared);
    expect(deleteItem()).toBeUndefined();
    renderMenu(solo);
    expect(deleteItem()).toBeDefined();
  });
});
