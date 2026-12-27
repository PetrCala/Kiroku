/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The delete button of the session screen. A saved session goes the way it does
 * from a list: at once, with the undo on the screen after. A running one, or
 * one that was never saved, can't be brought back, so those ask first.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import * as DS from '@userActions/DrinkingSession';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  clearEditBuffer: jest.fn(),
  isSessionStored: jest.fn(),
  removeDrinkingSessionData: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  dismissSessionOpRejection: jest.fn(),
}));
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  holdSessionDelete: jest.fn(),
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'Web',
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Friday', day: 'Dec 11', units: '6 units'}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
const mockPreferences = {
  drinks_to_units: {beer: 1},
  units_to_colors: {yellow: 5, orange: 10},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
// The capture screen, whose second tab has the button.
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => true,
}));

jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ElapsedTime', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypesView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FillerView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
// The header's people control and the shared session read on focus reach
// the API stack and the avatar image; a past session's delete needs neither.
jest.mock('@components/DrinkingSessionWindow/TogetherTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/JoinedSession/LeaveJoinedSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/LivePeopleButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/SharedSession/LeaveSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDrinkList', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionUndoToast', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionSummaryRow', () => ({
  __esModule: true,
  default: () => null,
}));
// The tab swipe reads the navigator, which this screen has none of here.
// The tabs' position is a shared value, and worklets' native part can't start
// in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/DrinkingSessionWindow/SessionTabPager', () => ({
  __esModule: true,
  default: ({
    activeTab,
    addPanel,
    detailsPanel,
  }: {
    activeTab: string;
    addPanel: React.ReactNode;
    detailsPanel: React.ReactNode;
  }) => (
    <>
      {addPanel}
      {activeTab === 'details' && detailsPanel}
    </>
  ),
}));
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({onTabPress}: {onTabPress: (tab: string) => void}) => (
      <Text onPress={() => onTabPress('details')}>details tab</Text>
    ),
  };
});
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({onDiscardPress}: {onDiscardPress: () => void}) => (
      <Text onPress={onDiscardPress}>delete row</Text>
    ),
  };
});

type ModalProps = {
  isVisible: boolean;
  danger?: boolean;
  title: string;
  confirmText: string;
  cancelText: string;
  onConfirm: () => void;
};
let mockAsk: ModalProps | undefined;
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ModalProps) => {
    if (props.danger) {
      mockAsk = props;
    }
    return null;
  },
}));

const saved = {
  schema_version: 2,
  type: CONST.SESSION.TYPES.EDIT,
  start_time: Date.UTC(2026, 11, 11, 19),
  end_time: Date.UTC(2026, 11, 11, 19),
  timezone: 'Europe/Prague',
  entries: {},
} as unknown as DrinkingSession;

const onNavigateBack = jest.fn();

async function pressDelete(session: DrinkingSession, isStored: boolean) {
  jest.mocked(DS.isSessionStored).mockReturnValue(isStored);
  render(
    <DrinkingSessionWindow
      onNavigateBack={onNavigateBack}
      sessionId="s1"
      session={session}
      onyxKey={
        session.ongoing
          ? ONYXKEYS.ONGOING_SESSION_DATA
          : ONYXKEYS.EDIT_SESSION_DATA
      }
      type={CONST.SESSION.TYPES.EDIT}
    />,
  );
  fireEvent.press(screen.getByText('details tab'));
  await act(async () => {
    fireEvent.press(screen.getByText('delete row'));
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAsk = undefined;
});

describe('deleting from the session screen', () => {
  it('holds the delete of a saved session and leaves, without asking', async () => {
    await pressDelete(saved, true);

    expect(mockAsk?.isVisible).toBe(false);
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith('s1', saved);
    expect(DS.clearEditBuffer).toHaveBeenCalledTimes(1);
    expect(onNavigateBack).toHaveBeenCalledWith(
      CONST.NAVIGATION.SESSION_ACTION.DISCARD,
    );
    expect(DS.removeDrinkingSessionData).not.toHaveBeenCalled();
  });

  it('asks before discarding a running one', async () => {
    const running = {...saved, ongoing: true} as DrinkingSession;
    await pressDelete(running, true);

    expect(mockAsk).toMatchObject({
      isVisible: true,
      title: 'liveSessionScreen.discardSessionPrompt',
      confirmText: 'liveSessionScreen.discardSessionConfirm',
      cancelText: 'liveSessionScreen.keepSession',
    });
    expect(SessionDelete.holdSessionDelete).not.toHaveBeenCalled();
    expect(onNavigateBack).not.toHaveBeenCalled();

    await act(async () => {
      mockAsk?.onConfirm();
      await Promise.resolve();
    });
    expect(DS.removeDrinkingSessionData).toHaveBeenCalledWith(
      'me',
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
  });

  it('asks before deleting one that only exists on this screen', async () => {
    await pressDelete(saved, false);

    expect(mockAsk).toMatchObject({
      isVisible: true,
      title: 'liveSessionScreen.deleteSessionPrompt',
      confirmText: 'sessionMenu.delete',
    });
    expect(SessionDelete.holdSessionDelete).not.toHaveBeenCalled();
  });
});
