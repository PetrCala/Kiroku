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
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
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
    default: ({onPress}: {onPress: () => void}) => (
      <Text testID="submit" onPress={onPress}>
        submit
      </Text>
    ),
  };
});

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
  render(<Screen route={{params}} navigation={{}} />);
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
