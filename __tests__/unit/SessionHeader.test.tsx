/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's header: the name is renamed where it stands, and the
 * button beside it ends a live session or saves a past one.
 *
 * What this pins down is the rename without a form. A tap on the name opens a
 * field, leaving the field keeps what was typed, and an empty field or an
 * untouched name writes nothing.
 */
import React from 'react';
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import SessionHeader from '@components/DrinkingSessionWindow/SessionHeader';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@userActions/DrinkingSession', () => ({
  updateSessionName: jest.fn(),
}));

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({heading: '#000000', icon: '#000000'}),
}));

let mockIsExtraSmall = false;
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({isExtraSmallScreenWidth: mockIsExtraSmall}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="icon" />};
});

jest.mock('@components/Tooltip', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));

jest.mock('@components/ElapsedTime', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {__esModule: true, default: () => <Text>0:00</Text>};
});

type PressableStandInProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  children?: React.ReactNode;
};

/** What the stand-ins hand to the touchable they render. */
type TouchableProps = PressableStandInProps & {
  accessibilityRole?: string;
  disabled?: boolean;
};

// The real pressables and the button reach into hover, tooltips and the
// keyboard-shortcut stack. The header only needs something to press.
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: PressableStandInProps) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});

jest.mock('@components/Pressable/PressableWithoutFeedback', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      accessibilityLabel,
      children,
    }: PressableStandInProps) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});

jest.mock('@components/Button', () => {
  const {TouchableOpacity, Text} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
      isDisabled,
    }: {
      text: string;
      onPress: () => void;
      testID?: string;
      isDisabled?: boolean;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        disabled={isDisabled}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});

jest.mock('@components/RNTextInput', () => {
  const ReactModule = require('react') as typeof React;
  const {TextInput} = require('react-native') as {
    TextInput: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ReactModule.forwardRef(
      (props: Record<string, unknown>, ref: React.ForwardedRef<unknown>) => (
        // eslint-disable-next-line react/jsx-props-no-spreading
        <TextInput {...props} ref={ref} />
      ),
    ),
  };
});

const mockUpdateSessionName = DS.updateSessionName as jest.Mock;

// 2026-09-18 is a Friday. 19:00 UTC is 21:00 in Prague.
const FRIDAY_EVENING = Date.UTC(2026, 8, 18, 19, 0);

function liveSession(extra: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    start_time: FRIDAY_EVENING,
    end_time: FRIDAY_EVENING,
    timezone: 'Europe/Prague',
    ongoing: true,
    type: CONST.SESSION.TYPES.LIVE,
    name: 'Bar crawl',
    ...extra,
  };
}

function renderHeader(
  session: DrinkingSession,
  onFinishPress: () => void = jest.fn(),
) {
  return render(
    <SessionHeader
      sessionId="session-1"
      session={session}
      onBackPress={jest.fn()}
      onFinishPress={onFinishPress}
      isFinishDisabled={false}
    />,
  );
}

function typeOverName(text: string) {
  fireEvent.press(screen.getByTestId('session-name-button'));
  const input = screen.getByTestId('session-name-input');
  fireEvent.changeText(input, text);
  fireEvent(input, 'blur');
}

describe('SessionHeader', () => {
  beforeEach(() => {
    mockUpdateSessionName.mockClear();
    mockIsExtraSmall = false;
  });

  it('gives the pencil’s room to the name on the narrowest phones', () => {
    const {unmount} = renderHeader(liveSession());
    const pencil = () =>
      within(screen.getByTestId('session-name-button')).queryByTestId('icon');
    expect(pencil()).toBeTruthy();
    unmount();

    mockIsExtraSmall = true;
    renderHeader(liveSession());
    expect(pencil()).toBeNull();
    fireEvent.press(screen.getByTestId('session-name-button'));
    expect(screen.getByTestId('session-name-input')).toBeTruthy();
  });

  it('shows the name, and a field holding it once the name is tapped', () => {
    renderHeader(liveSession());
    expect(screen.getByTestId('session-name-heading').props.children).toBe(
      'Bar crawl',
    );
    expect(screen.queryByTestId('session-name-input')).toBeNull();

    fireEvent.press(screen.getByTestId('session-name-button'));
    expect(screen.getByTestId('session-name-input').props.value).toBe(
      'Bar crawl',
    );
  });

  it('keeps what was typed when the field is left', () => {
    const session = liveSession();
    renderHeader(session);
    typeOverName('  Pub quiz ');

    expect(mockUpdateSessionName).toHaveBeenCalledTimes(1);
    expect(mockUpdateSessionName).toHaveBeenCalledWith(
      'session-1',
      session,
      'Pub quiz',
    );
    // The field closes either way; the name on show comes from the session.
    expect(screen.queryByTestId('session-name-input')).toBeNull();
  });

  it('writes nothing for an empty field or an untouched name', () => {
    renderHeader(liveSession());
    typeOverName('');
    typeOverName('Bar crawl');
    expect(mockUpdateSessionName).not.toHaveBeenCalled();
  });

  it('drops the draft on Escape', () => {
    renderHeader(liveSession());
    fireEvent.press(screen.getByTestId('session-name-button'));
    const input = screen.getByTestId('session-name-input');
    fireEvent.changeText(input, 'Pub quiz');
    fireEvent(input, 'keyPress', {nativeEvent: {key: 'Escape'}});
    fireEvent(input, 'blur');
    expect(mockUpdateSessionName).not.toHaveBeenCalled();
  });

  it('refuses a name the rules reject and says why', () => {
    renderHeader(liveSession());
    typeOverName('fuck this');
    expect(mockUpdateSessionName).not.toHaveBeenCalled();
    expect(screen.getByTestId('session-name-error')).toBeTruthy();
  });

  it('reads "End session" while live and "Save" for a past session', () => {
    const onFinishPress = jest.fn();
    const {unmount} = renderHeader(liveSession(), onFinishPress);
    expect(screen.getByText('liveSessionScreen.endSession')).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-finish-button'));
    expect(onFinishPress).toHaveBeenCalledTimes(1);
    unmount();

    renderHeader(
      liveSession({
        ongoing: false,
        end_time: FRIDAY_EVENING + 3_600_000,
      }),
    );
    expect(screen.getByText('common.save')).toBeTruthy();
  });

  // A shared session's name is its host's to change, and only they end it.
  it('shows a shared session name without a way to rename it', () => {
    render(
      <SessionHeader
        sessionId="session-1"
        session={liveSession()}
        onBackPress={jest.fn()}
        onFinishPress={jest.fn()}
        isFinishDisabled={false}
        canRename={false}
      />,
    );
    expect(screen.getByTestId('session-name-heading').props.children).toBe(
      'Bar crawl',
    );
    expect(screen.queryByTestId('session-name-button')).toBeNull();
    expect(screen.queryByTestId('session-name-input')).toBeNull();
  });

  it('leaves out the end for someone who cannot end the session', () => {
    const {Text} = jest.requireActual<{
      Text: React.ComponentType<{testID?: string; children?: string}>;
    }>('react-native');
    render(
      <SessionHeader
        sessionId="session-1"
        session={liveSession()}
        onBackPress={jest.fn()}
        onFinishPress={jest.fn()}
        isFinishDisabled={false}
        shouldShowFinish={false}
        accessory={<Text testID="header-accessory">Invite</Text>}
      />,
    );
    expect(screen.queryByTestId('session-finish-button')).toBeNull();
    expect(screen.queryByTestId('session-leave-button')).toBeNull();
    expect(screen.getByTestId('header-accessory')).toBeTruthy();
  });

  it('has Leave in its place, and never both', () => {
    const onLeavePress = jest.fn();
    const props = {
      sessionId: 'session-1',
      session: liveSession(),
      onBackPress: jest.fn(),
      onFinishPress: jest.fn(),
      isFinishDisabled: false,
      onLeavePress,
    };
    const {unmount} = render(
      // eslint-disable-next-line react/jsx-props-no-spreading
      <SessionHeader {...props} shouldShowFinish={false} />,
    );
    fireEvent.press(screen.getByTestId('session-leave-button'));
    expect(onLeavePress).toHaveBeenCalledTimes(1);
    unmount();

    // The host ends the session from here, and leaves from the Details tab.
    // eslint-disable-next-line react/jsx-props-no-spreading
    render(<SessionHeader {...props} />);
    expect(screen.getByTestId('session-finish-button')).toBeTruthy();
    expect(screen.queryByTestId('session-leave-button')).toBeNull();
  });
});
