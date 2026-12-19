/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

import {act, renderHook} from '@testing-library/react-native';
import useOpenSessionWhenMember from '@hooks/useOpenSessionWhenMember';
import type {JoinResult} from '@userActions/SharedSessionJoin';
import {navigateToJoinedSession} from '@userActions/SharedSessionJoin';

jest.mock('@userActions/SharedSessionJoin', () => ({
  __esModule: true,
  navigateToJoinedSession: jest.fn(),
}));

const mockedNavigate = jest.mocked(navigateToJoinedSession);
const SHARED = '-Nshared00000000000';

beforeEach(() => {
  jest.clearAllMocks();
});

function render(shouldOpen: boolean, open: () => Promise<JoinResult>) {
  return renderHook(
    ({isMember}: {isMember: boolean}) =>
      useOpenSessionWhenMember(isMember, open),
    {initialProps: {isMember: shouldOpen}},
  );
}

describe('useOpenSessionWhenMember', () => {
  it('does nothing for someone who is not a member', () => {
    const open = jest.fn(() =>
      Promise.resolve({sessionId: SHARED, isOpen: true}),
    );
    const {result} = render(false, open);

    expect(result.current).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('opens the session once and goes to it', async () => {
    const open = jest.fn(() =>
      Promise.resolve({sessionId: SHARED, isOpen: true}),
    );
    const {result, rerender} = render(true, open);

    expect(result.current).toBe(true);
    await act(async () => {
      await Promise.resolve();
    });
    rerender({isMember: true});

    expect(open).toHaveBeenCalledTimes(1);
    expect(mockedNavigate).toHaveBeenCalledWith(SHARED, true);
  });

  it('goes back to offering the join when the session cannot open', async () => {
    const open = jest.fn(() =>
      Promise.resolve({sessionId: SHARED, isOpen: false}),
    );
    const {result} = render(true, open);

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current).toBe(false);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('goes back to offering the join when opening fails', async () => {
    const open = jest.fn(() => Promise.reject(new Error('offline')));
    const {result, rerender} = render(true, open);

    await act(async () => {
      await Promise.resolve();
    });
    rerender({isMember: true});

    expect(result.current).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
