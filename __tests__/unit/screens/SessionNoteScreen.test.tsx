/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The limit on a session note. The real form runs under the screen, because it
 * only acts on an error filed under one of its own inputs: the screen used to
 * file this one elsewhere, and notes of any length were saved.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Navigation from '@libs/Navigation/Navigation';
import SessionNoteScreen from '@screens/DrinkingSession/SessionNoteScreen';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

const mockSession: {current: DrinkingSession | undefined} = {
  current: undefined,
};

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@libs/DrinkingSessionUtils', () => ({
  __esModule: true,
  getDrinkingSessionData: () => mockSession.current,
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  updateNote: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key, preferredLocale: 'en'}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({flexGrow1: {}, ph5: {}, mb6: {}}),
}));

jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
// The form's frame and its save button.
jest.mock('@components/Form/FormWrapper', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      onSubmit,
      submitButtonText,
    }: {
      children: React.ReactNode;
      onSubmit: () => void;
      submitButtonText: string;
    }) => (
      <>
        {children}
        <Text onPress={onSubmit}>{submitButtonText}</Text>
      </>
    ),
  };
});
jest.mock('@components/TextInput', () => {
  const ReactNative = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
    TextInput: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      value,
      errorText,
      onInputChange,
    }: {
      value: string;
      errorText: string;
      onInputChange: (value: string) => void;
    }) => (
      <>
        <ReactNative.TextInput
          testID="note"
          value={value}
          onChangeText={onInputChange}
        />
        <ReactNative.Text>{errorText}</ReactNative.Text>
      </>
    ),
  };
});

const LIMIT = CONST.SESSION_NOTE_CHARACTER_LIMIT;
const TOO_LONG = 'sessionNoteScreen.error.noteTooLongError';

type AnyScreen = React.ComponentType<{
  route: {params: {sessionId: string}};
  navigation: unknown;
}>;
const Screen = SessionNoteScreen as unknown as AnyScreen;

function openNote(note: string) {
  mockSession.current = {start_time: 1_000, end_time: 2_000, note};
  render(<Screen route={{params: {sessionId: 'session-1'}}} navigation={{}} />);
}

const type = (note: string) =>
  fireEvent.changeText(screen.getByTestId('note'), note);
const save = () => fireEvent.press(screen.getByText('common.save'));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the session note limit', () => {
  it('saves a note of exactly the limit', () => {
    openNote('');
    type('a'.repeat(LIMIT));
    save();

    expect(DS.updateNote).toHaveBeenCalledWith(
      mockSession.current,
      'a'.repeat(LIMIT),
    );
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('keeps a longer note on the screen and says why', () => {
    openNote('');
    type('a'.repeat(LIMIT + 1));
    save();

    expect(screen.getByText(TOO_LONG)).toBeTruthy();
    expect(DS.updateNote).not.toHaveBeenCalled();
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });

  it('opens a note saved over the limit whole, and takes it once shortened', () => {
    const stored = 'a'.repeat(LIMIT + 50);
    openNote(stored);
    expect(screen.getByTestId('note').props.value).toBe(stored);

    save();
    expect(screen.getByText(TOO_LONG)).toBeTruthy();
    expect(DS.updateNote).not.toHaveBeenCalled();

    type('Pub quiz');
    expect(screen.queryByText(TOO_LONG)).toBeNull();
    save();
    expect(DS.updateNote).toHaveBeenCalledWith(mockSession.current, 'Pub quiz');
  });
});
