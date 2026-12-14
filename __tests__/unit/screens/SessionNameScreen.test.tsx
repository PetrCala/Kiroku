/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the rename screen stores.
 *
 * A session without a name shows a generated default, worked out wherever the
 * session is shown. The rename field opens on that default, so the screen has
 * to tell a rename from saving the suggestion as it stands: only a name the
 * user typed may be stored, or the default would be frozen in whatever
 * language it was first shown in.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import SessionNameScreen from '@screens/DrinkingSession/SessionNameScreen';
import * as DS from '@userActions/DrinkingSession';
import type {DrinkingSession} from '@src/types/onyx';

const SESSION_ID = 'session-1';
const DEFAULT_NAME = 'Friday evening';

const mockFormProps: {current: Record<string, unknown> | null} = {
  current: null,
};
const mockInputProps: {current: Record<string, unknown> | null} = {
  current: null,
};
const mockSession: {current: DrinkingSession | undefined} = {
  current: undefined,
};

jest.mock('@components/Form/FormProvider', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockFormProps.current = props;
    const {children} = props as {children: React.ReactNode};
    return children;
  },
}));
jest.mock('@components/Form/InputWrapper', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockInputProps.current = props;
    return null;
  },
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {__esModule: true, default: Text};
});
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () =>
    mockSession.current ? {'session-1': mockSession.current} : {},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({flexGrow1: {}, ph5: {}, mb6: {}}),
}));

jest.mock('@libs/DrinkingSessionUtils', () => ({
  __esModule: true,
  getDrinkingSessionData: () => undefined,
}));
// The naming rule has its own tests; a fixed default keeps these about what
// the screen does with it.
jest.mock('@libs/SessionName', () => ({
  __esModule: true,
  getDefaultSessionName: () => 'Friday evening',
  getSessionDisplayName: (shown?: {name?: string}) =>
    shown?.name?.trim() ? shown.name.trim() : 'Friday evening',
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  addErrorMessage: jest.fn(),
}));
jest.mock('@libs/ValidationUtils', () => ({
  __esModule: true,
  isValidSessionName: () => true,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  updateSessionName: jest.fn(),
}));

type AnyRoute = {params: {sessionId: string; backTo?: string}};
type AnyScreen = React.ComponentType<{route: AnyRoute; navigation: unknown}>;

function session(extra: Partial<DrinkingSession> = {}): DrinkingSession {
  return {start_time: 1_000, end_time: 2_000, ...extra};
}

/** Render the screen for `current` and submit the form with `typed`. */
function submit(current: DrinkingSession, typed: string): void {
  mockSession.current = current;
  mockFormProps.current = null;
  mockInputProps.current = null;
  const Screen = SessionNameScreen as AnyScreen;
  render(<Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />);
  getSubmit()({name: typed});
}

/** The `onSubmit` the screen handed to its form on the last render. */
function getSubmit(): (values: {name: string}) => void {
  return mockFormProps.current?.onSubmit as (values: {name: string}) => void;
}

const mockedUpdateSessionName = jest.mocked(DS.updateSessionName);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SessionNameScreen', () => {
  it('opens on the generated default when the session has no name', () => {
    submit(session(), DEFAULT_NAME);
    expect(mockInputProps.current?.defaultValue).toBe(DEFAULT_NAME);
  });

  it('opens on the name the user gave', () => {
    submit(session({name: 'Pub quiz'}), 'Pub quiz');
    expect(mockInputProps.current?.defaultValue).toBe('Pub quiz');
  });

  it('stores a name the user typed, trimmed', () => {
    const current = session();
    submit(current, '  Pub quiz ');
    expect(mockedUpdateSessionName).toHaveBeenCalledWith(
      SESSION_ID,
      current,
      'Pub quiz',
    );
  });

  it('stores no name when the default is saved as it stands', () => {
    const current = session();
    submit(current, DEFAULT_NAME);
    expect(mockedUpdateSessionName).toHaveBeenCalledWith(
      SESSION_ID,
      current,
      '',
    );
  });

  it('clears the name when the default is typed back over it', () => {
    const current = session({name: 'Pub quiz'});
    submit(current, ` ${DEFAULT_NAME} `);
    expect(mockedUpdateSessionName).toHaveBeenCalledWith(
      SESSION_ID,
      current,
      '',
    );
  });
});
