/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The live screen's word on a change the server took back (Sessions v2 W6b). */
import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import SessionOpRejectionToast from '@components/DrinkingSessionWindow/SessionOpRejectionToast';
import getSessionOpRejectionMessage from '@libs/SessionOpRejectionMessage';
import {
  dismissSessionOpRejection,
  markSessionOpRejectionTold,
} from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {
  SessionOpRejection,
  SessionOpRejectionList,
  SharedSession,
} from '@src/types/onyx';

let mockRejections: SessionOpRejectionList | undefined;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [mockRejections, {status: 'loaded'}],
  default: {connect: jest.fn(), merge: jest.fn(), METHOD: {}},
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  dismissSessionOpRejection: jest.fn(),
  markSessionOpRejectionTold: jest.fn(),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
const mockTranslate = (key: string, params?: {displayName: string}) =>
  params ? `${key} ${params.displayName}` : key;
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});

const mockedDismiss = jest.mocked(dismissSessionOpRejection);
const CODE = CONST.SHARED_SESSION.OP_ERROR_CODE;
const KEY = 'sharedSessionOps.rejected';
const SHOWN_FOR = CONST.SHARED_SESSION.REJECTION_NOTICE_MS;

const sharedSession = {
  member_profiles: {sam: {display_name: 'Sam'}, blank: {display_name: ' '}},
} as unknown as SharedSession;

function rejection(
  overrides: Partial<SessionOpRejection> = {},
): SessionOpRejection {
  return {
    sessionId: 's1',
    type: CONST.SESSION_OP.TYPE.CLAIM_ENTRY,
    status: 409,
    message: 'No',
    at: 1000,
    ...overrides,
  };
}

function toast(isVisible = true) {
  return (
    <SessionOpRejectionToast
      sessionId="s1"
      sharedSession={sharedSession}
      isVisible={isVisible}
    />
  );
}

beforeEach(() => {
  mockedDismiss.mockReset();
  mockRejections = undefined;
});

describe('getSessionOpRejectionMessage', () => {
  const say = (overrides: Partial<SessionOpRejection>) =>
    getSessionOpRejectionMessage(
      rejection(overrides),
      sharedSession,
      mockTranslate as never,
    );

  it('names who claimed the drink first, when it knows', () => {
    const code = CODE.ALREADY_CLAIMED;
    expect(say({code, claimed_by: 'sam'})).toBe(`${KEY}.alreadyClaimed Sam`);
    const generic = `${KEY}.alreadyClaimedGeneric`;
    expect(say({code, claimed_by: 'blank'})).toBe(generic);
    expect(say({code, claimed_by: 'nobody'})).toBe(generic);
    expect(say({code})).toBe(generic);
  });

  it.each([
    [CODE.NOT_ADMIN, 'notAdmin'],
    [CODE.NOT_MEMBER, 'notMember'],
    [CODE.NOT_ALLOWED, 'notAllowed'],
    [CODE.NOT_TARGET, 'notTarget'],
    [CODE.NO_ENTRY, 'entryGone'],
    [CODE.ENTRY_DELETED, 'entryGone'],
    [CODE.OUTSIDE_WINDOW, 'outsideWindow'],
    [CODE.SESSION_ENDED, 'sessionEnded'],
    [CODE.BAD_TARGET, 'badTarget'],
    [undefined, 'generic'],
  ])('has a line for %s', (code, line) => {
    expect(say({code})).toBe(`${KEY}.${line}`);
  });
});

describe('SessionOpRejectionToast', () => {
  // In here and not at the top: the library's own cleanup waits on real timers.
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows nothing while nothing was refused, or only elsewhere', () => {
    mockRejections = {op1: rejection({sessionId: 's2'})};
    render(toast());
    expect(screen.queryByTestId('session-op-rejection-toast')).toBeNull();
    act(() => jest.advanceTimersByTime(SHOWN_FOR));
    expect(mockedDismiss).not.toHaveBeenCalled();
  });

  it('says why for a few seconds, then clears the record', () => {
    mockRejections = {op1: rejection({code: CODE.NOT_ADMIN})};
    render(toast());
    expect(screen.getByText(`${KEY}.notAdmin`)).toBeTruthy();
    act(() => jest.advanceTimersByTime(SHOWN_FOR - 1));
    expect(mockedDismiss).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(mockedDismiss.mock.calls.map(([opId]) => opId)).toEqual(['op1']);
  });

  it('shows the oldest first, and those that read the same as one', () => {
    mockRejections = {
      other: rejection({code: CODE.NOT_ADMIN, at: 3000}),
      second: rejection({code: CODE.NO_ENTRY, at: 2000}),
      first: rejection({code: CODE.ENTRY_DELETED, at: 1000}),
    };
    render(toast());
    expect(screen.getByText(`${KEY}.entryGone`)).toBeTruthy();
    act(() => jest.advanceTimersByTime(SHOWN_FOR));
    expect(mockedDismiss.mock.calls.map(([opId]) => opId)).toEqual([
      'first',
      'second',
    ]);

    const {other} = mockRejections;
    mockRejections = {other};
    screen.rerender(toast());
    expect(screen.getByText(`${KEY}.notAdmin`)).toBeTruthy();
  });

  it('waits, clock and all, until the user can see it', () => {
    mockRejections = {op1: rejection()};
    render(toast(false));
    expect(screen.queryByTestId('session-op-rejection-toast')).toBeNull();
    act(() => jest.advanceTimersByTime(SHOWN_FOR * 2));
    expect(mockedDismiss).not.toHaveBeenCalled();

    screen.rerender(toast(true));
    expect(screen.getByText(`${KEY}.generic`)).toBeTruthy();
    act(() => jest.advanceTimersByTime(SHOWN_FOR));
    expect(mockedDismiss).toHaveBeenCalledTimes(1);
  });

  it('says once where a late drink can still be saved, and keeps its record', () => {
    const late = rejection({
      type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
      code: CODE.OUTSIDE_WINDOW,
      late_drinks: {
        e: {
          ts: 1,
          key: 'beer',
          count: 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
        },
      },
    });
    mockRejections = {late, admin: rejection({code: CODE.NOT_ADMIN, at: 3000})};
    const {unmount} = render(toast());
    expect(screen.getByText('lateDrinks.notice')).toBeTruthy();
    act(() => jest.advanceTimersByTime(SHOWN_FOR));
    expect(markSessionOpRejectionTold).toHaveBeenCalledTimes(1);
    expect(markSessionOpRejectionTold).toHaveBeenCalledWith('late');
    expect(mockedDismiss).not.toHaveBeenCalled();

    // On another screen, or the next time on this one.
    unmount();
    mockRejections = {late: {...late, is_told: true}};
    render(toast());
    expect(screen.queryByText('lateDrinks.notice')).toBeNull();
  });

  it('has the plain line for a late drink that was not the user’s', () => {
    mockRejections = {
      late: rejection({
        type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
        code: CODE.OUTSIDE_WINDOW,
      }),
    };
    render(toast());
    expect(screen.getByText(`${KEY}.outsideWindow`)).toBeTruthy();
    act(() => jest.advanceTimersByTime(SHOWN_FOR));
    expect(mockedDismiss).toHaveBeenCalledTimes(1);
  });
});
