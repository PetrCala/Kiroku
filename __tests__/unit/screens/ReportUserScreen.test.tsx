/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the report screen offers and sends, for each place it opens from.
 *
 * From a person it offers the general reasons and preselects none. From a
 * photo it starts on the photo reason. From a session it starts on the session
 * reason, and sends the session id with the reasons that can be about the
 * session, never with the name or profile photo reasons, which are about the
 * profile. When the user also blocks, the report goes first: the block hides
 * the session, so a session report sent after it would find nothing.
 *
 * What it says after submitting follows the write: "received" only once the
 * server has answered, "saved" while offline, and the error when refused.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import ReportUserScreen from '@screens/Profile/ReportUserScreen';
import * as Block from '@userActions/Block';
import * as Report from '@userActions/Report';
import CONST from '@src/CONST';

const OWNER = 'friend-1';
const SESSION_ID = 'session-1';
const PHOTO_PATH = `session_images/${OWNER}/${SESSION_ID}/p1.jpg`;

jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ConfirmModal', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({isVisible, title}: {isVisible: boolean; title: string}) =>
      isVisible ? <Text testID="modal">{title}</Text> : null,
  };
});
jest.mock('@components/ErrorMessageRow', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      errors,
      onClose,
    }: {
      errors?: Record<string, string> | null;
      onClose: () => void;
    }) =>
      Object.values(errors ?? {}).map(message => (
        <Text key={message} testID="error" onPress={onClose}>
          {message}
        </Text>
      )),
  };
});
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {__esModule: true, default: Text};
});
// A reason row: its title, marked when selected.
jest.mock('@components/MenuItem', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      title,
      isSelected,
      onPress,
    }: {
      title: string;
      isSelected: boolean;
      onPress: () => void;
    }) => (
      <Text
        testID="reason"
        onPress={onPress}
        accessibilityState={{selected: isSelected}}>
        {title}
      </Text>
    ),
  };
});
jest.mock('@components/TextInput', () => {
  const {TextInput} = require('react-native') as {
    TextInput: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      value,
      onChangeText,
    }: {
      value: string;
      onChangeText: (text: string) => void;
    }) => (
      <TextInput
        testID="description"
        accessibilityLabel="description"
        accessibilityHint="description"
        value={value}
        onChangeText={onChangeText}
      />
    ),
  };
});
jest.mock('@components/CheckboxWithLabel', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      isChecked,
      onInputChange,
    }: {
      isChecked: boolean;
      onInputChange: (value: boolean) => void;
    }) => (
      <Text testID="also-block" onPress={() => onInputChange(!isChecked)}>
        also block
      </Text>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      isLoading,
      isDisabled,
    }: {
      onPress: () => void;
      isLoading: boolean;
      isDisabled: boolean;
    }) => (
      <Text
        testID="submit"
        onPress={onPress}
        accessibilityState={{busy: isLoading, disabled: isDisabled}}>
        submit
      </Text>
    ),
  };
});

const mockOffline = {current: false};
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockOffline.current}),
}));
// What PRIVACY_METADATA holds about the report, as the screen selects it.
const mockReport: {current: Record<string, unknown> | undefined} = {
  current: undefined,
};
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), METHOD: {MERGE: 'merge', SET: 'set'}},
  useOnyx: () => [mockReport.current],
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useStyledSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({safeAreaPaddingBottomStyle: {}}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));

// One log for both actions, so the test can see which went first.
const mockCalls: string[] = [];
jest.mock('@userActions/Report', () => ({
  __esModule: true,
  reportUser: jest.fn(() => mockCalls.push('report')),
  forgetReportOutcome: jest.fn(),
  clearReportError: jest.fn(),
}));
jest.mock('@userActions/Block', () => ({
  __esModule: true,
  blockUser: jest.fn(() => mockCalls.push('block')),
}));

type Params = {userID: string; objectPath?: string; sessionId?: string};
type AnyScreen = React.ComponentType<{
  route: {params: Params};
  navigation: unknown;
}>;

function renderScreen(params: Params) {
  const Screen = ReportUserScreen as AnyScreen;
  const element = () => <Screen route={{params}} navigation={{}} />;
  const view = render(element());
  // Onyx and the network are mocked, so a change in them needs a new render.
  return () => view.rerender(element());
}

function submitState(): {busy: boolean; disabled: boolean} {
  return screen.getByTestId('submit').props.accessibilityState as {
    busy: boolean;
    disabled: boolean;
  };
}

function reasonTitles(): string[] {
  return screen
    .getAllByTestId('reason')
    .map(row => row.props.children as string);
}

function selectedReason(): string | undefined {
  return screen
    .getAllByTestId('reason')
    .find(row => (row.props.accessibilityState as {selected: boolean}).selected)
    ?.props.children as string | undefined;
}

const mockedReportUser = jest.mocked(Report.reportUser);
const mockedBlockUser = jest.mocked(Block.blockUser);

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
  mockOffline.current = false;
  mockReport.current = undefined;
});

describe('after submitting', () => {
  function submit() {
    const rerender = renderScreen({userID: OWNER});
    fireEvent.press(screen.getByText('reportUserScreen.reasons.harassment'));
    fireEvent.press(screen.getByTestId('submit'));
    return (report: Record<string, unknown>) => {
      mockReport.current = report;
      rerender();
    };
  }

  it('says "received" only once the server has answered', () => {
    const answer = submit();
    answer({pendingAction: 'add'});
    expect(screen.queryByTestId('modal')).toBeNull();
    expect(submitState()).toEqual({busy: true, disabled: true});

    answer({isConfirmed: true});
    expect(screen.getByTestId('modal').props.children).toBe(
      'reportUserScreen.successTitle',
    );
  });

  it('says the report is saved while offline', () => {
    mockOffline.current = true;
    const answer = submit();
    answer({pendingAction: 'add'});
    expect(screen.getByTestId('modal').props.children).toBe(
      'reportUserScreen.queuedTitle',
    );
    expect(submitState().busy).toBe(false);
  });

  it('shows why when the server refuses, and lets the user retry', () => {
    const answer = submit();
    answer({errors: {1: 'refused'}});
    expect(screen.queryByTestId('modal')).toBeNull();
    expect(screen.getByTestId('error').props.children).toBe('refused');
    expect(submitState()).toEqual({busy: false, disabled: false});
  });

  it('works again after the error is dismissed', () => {
    const answer = submit();
    answer({errors: {1: 'refused'}});
    fireEvent.press(screen.getByTestId('error'));
    expect(Report.clearReportError).toHaveBeenCalledWith(OWNER);

    answer({});
    expect(submitState()).toEqual({busy: false, disabled: false});
    fireEvent.press(screen.getByTestId('submit'));
    expect(mockedReportUser).toHaveBeenCalledTimes(2);
  });

  it('forgets how an earlier report ended when it opens', () => {
    renderScreen({userID: OWNER});
    expect(Report.forgetReportOutcome).toHaveBeenCalledWith(OWNER);
  });
});

describe('opened from a person', () => {
  it('offers the general reasons, with none chosen', () => {
    renderScreen({userID: OWNER});
    expect(screen.getByText('reportUserScreen.prompt')).toBeTruthy();
    expect(reasonTitles()).toEqual([
      'reportUserScreen.reasons.inappropriateName',
      'reportUserScreen.reasons.inappropriatePhoto',
      'reportUserScreen.reasons.harassment',
      'reportUserScreen.reasons.other',
    ]);
    expect(selectedReason()).toBeUndefined();
  });

  it('sends the person and the reason only', () => {
    renderScreen({userID: OWNER});
    fireEvent.press(screen.getByText('reportUserScreen.reasons.harassment'));
    fireEvent.press(screen.getByTestId('submit'));
    expect(mockedReportUser).toHaveBeenCalledWith(
      OWNER,
      CONST.REPORT.REASON.HARASSMENT,
      undefined,
      undefined,
      undefined,
    );
  });
});

describe('opened from a photo', () => {
  it('starts on the photo reason and sends its path', () => {
    renderScreen({userID: OWNER, objectPath: PHOTO_PATH});
    expect(screen.getByText('reportUserScreen.photoPrompt')).toBeTruthy();
    expect(reasonTitles()[0]).toBe('reportUserScreen.reasons.sessionPhoto');
    expect(selectedReason()).toBe('reportUserScreen.reasons.sessionPhoto');

    fireEvent.press(screen.getByTestId('submit'));
    expect(mockedReportUser).toHaveBeenCalledWith(
      OWNER,
      CONST.REPORT.REASON.PHOTO,
      undefined,
      PHOTO_PATH,
      undefined,
    );
  });
});

describe('opened from a session', () => {
  it('starts on the session reason, ahead of the general ones', () => {
    renderScreen({userID: OWNER, sessionId: SESSION_ID});
    expect(screen.getByText('reportUserScreen.sessionPrompt')).toBeTruthy();
    expect(reasonTitles()).toEqual([
      'reportUserScreen.reasons.session',
      'reportUserScreen.reasons.inappropriateName',
      'reportUserScreen.reasons.inappropriatePhoto',
      'reportUserScreen.reasons.harassment',
      'reportUserScreen.reasons.other',
    ]);
    expect(selectedReason()).toBe('reportUserScreen.reasons.session');
  });

  it('sends the session id with the session reason and the description', () => {
    renderScreen({userID: OWNER, sessionId: SESSION_ID});
    fireEvent.changeText(screen.getByTestId('description'), '  Not okay  ');
    fireEvent.press(screen.getByTestId('submit'));
    expect(mockedReportUser).toHaveBeenCalledWith(
      OWNER,
      CONST.REPORT.REASON.SESSION,
      'Not okay',
      undefined,
      SESSION_ID,
    );
  });

  it.each([
    ['harassment', CONST.REPORT.REASON.HARASSMENT],
    ['other', CONST.REPORT.REASON.OTHER],
  ])('sends the session id with "%s" too', (key, reason) => {
    renderScreen({userID: OWNER, sessionId: SESSION_ID});
    fireEvent.press(screen.getByText(`reportUserScreen.reasons.${key}`));
    fireEvent.press(screen.getByTestId('submit'));
    expect(mockedReportUser).toHaveBeenCalledWith(
      OWNER,
      reason,
      undefined,
      undefined,
      SESSION_ID,
    );
  });

  it.each([
    ['inappropriateName', CONST.REPORT.REASON.INAPPROPRIATE_NAME],
    ['inappropriatePhoto', CONST.REPORT.REASON.INAPPROPRIATE_PHOTO],
  ])(
    'leaves the session out of "%s", which is about the profile',
    (key, reason) => {
      renderScreen({userID: OWNER, sessionId: SESSION_ID});
      fireEvent.press(screen.getByText(`reportUserScreen.reasons.${key}`));
      fireEvent.press(screen.getByTestId('submit'));
      expect(mockedReportUser).toHaveBeenCalledWith(
        OWNER,
        reason,
        undefined,
        undefined,
        undefined,
      );
    },
  );

  it('reports before it blocks', () => {
    renderScreen({userID: OWNER, sessionId: SESSION_ID});
    fireEvent.press(screen.getByTestId('also-block'));
    fireEvent.press(screen.getByTestId('submit'));
    expect(mockedBlockUser).toHaveBeenCalledWith(OWNER);
    expect(mockCalls).toEqual(['report', 'block']);
  });
});
