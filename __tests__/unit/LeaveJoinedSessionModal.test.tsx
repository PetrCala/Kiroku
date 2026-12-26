/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * When leaving joined sessions fails, an alert says so. iOS drops an alert that
 * comes while a sheet is on its way out, so it waits until the sheet is gone,
 * whichever way that happens, and comes once.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import LeaveJoinedSessionModal from '@components/JoinedSession/LeaveJoinedSessionModal';
import * as ErrorUtils from '@libs/ErrorUtils';
import {leaveJoinedSession} from '@userActions/JoinedSession';
import ERRORS from '@src/ERRORS';

jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  leaveJoinedSession: jest.fn(),
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@hooks/useIsStillInFront', () => ({
  __esModule: true,
  default: () => () => true,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

type ConfirmProps = {
  isVisible: boolean;
  isConfirmLoading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onModalHide: () => void;
};
// The sheet's own say on when it's gone, which a test gives.
let mockSheet: ConfirmProps;
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ConfirmProps) => {
    mockSheet = props;
    return null;
  },
}));

type Answer = Awaited<ReturnType<typeof leaveJoinedSession>>;

const raiseAppError = jest.mocked(ErrorUtils.raiseAppError);
const onLeft = jest.fn();
let answer: (result: Answer) => Promise<void>;

function Host() {
  const [isVisible, setIsVisible] = React.useState(true);
  return (
    <LeaveJoinedSessionModal
      sessionId="mine"
      isVisible={isVisible}
      onClose={() => setIsVisible(false)}
      onLeft={onLeft}
    />
  );
}

/** Opens the question and answers it with yes; the server takes its time. */
function leave() {
  const view = render(<Host />);
  act(() => mockSheet.onConfirm());
  expect(mockSheet.isConfirmLoading).toBe(true);
  return view;
}

const hide = () => act(() => mockSheet.onModalHide());

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(leaveJoinedSession).mockReturnValue(
    new Promise(resolve => {
      answer = async result => {
        await act(async () => resolve(result));
      };
    }),
  );
});

describe('LeaveJoinedSessionModal', () => {
  it('says that leaving failed once the sheet is gone, and only once', async () => {
    leave();
    await answer({kind: 'offline'});
    expect(mockSheet.isVisible).toBe(false);
    expect(raiseAppError).not.toHaveBeenCalled();

    hide();
    expect(raiseAppError).toHaveBeenCalledTimes(1);
    expect(raiseAppError).toHaveBeenCalledWith(
      ERRORS.SESSION.LEAVE_JOINED_FAILED,
      new Error('offline'),
    );
    expect(onLeft).not.toHaveBeenCalled();

    hide();
    expect(raiseAppError).toHaveBeenCalledTimes(1);
  });

  it('says so when its screen goes before the sheet is gone', async () => {
    const {unmount} = leave();
    await answer({kind: 'offline'});
    expect(raiseAppError).not.toHaveBeenCalled();
    unmount();
    expect(raiseAppError).toHaveBeenCalledTimes(1);
  });

  it('says so at once when the sheet was closed before the answer', async () => {
    leave();
    act(() => mockSheet.onCancel());
    hide();
    expect(raiseAppError).not.toHaveBeenCalled();
    await answer({kind: 'offline'});
    expect(raiseAppError).toHaveBeenCalledTimes(1);
  });

  it('waits for a sheet that was closed only just before the answer', async () => {
    leave();
    act(() => mockSheet.onCancel());
    await answer({kind: 'offline'});
    expect(raiseAppError).not.toHaveBeenCalled();
    hide();
    expect(raiseAppError).toHaveBeenCalledTimes(1);
  });

  it('says so when its screen was gone before the answer', async () => {
    const {unmount} = leave();
    unmount();
    expect(raiseAppError).not.toHaveBeenCalled();
    await answer({kind: 'offline'});
    expect(raiseAppError).toHaveBeenCalledTimes(1);
  });

  it('says nothing once they are out', async () => {
    const {unmount} = leave();
    await answer({kind: 'ok'});
    expect(onLeft).toHaveBeenCalledTimes(1);
    hide();
    unmount();
    expect(raiseAppError).not.toHaveBeenCalled();
  });
});
