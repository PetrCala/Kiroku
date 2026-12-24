/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and RTDB-shaped fields are dictated elsewhere */

/**
 * The one-time question before the location permission. Allowing it turns
 * tagging on, which is the user's own change; a "no" only leaves the mark that
 * they were asked, and nobody needs to hear that it wasn't saved.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import showAlert from '@components/Alert';
import LocationTaggingPrompt from '@components/LocationTaggingPrompt';
import requestPermission from '@libs/Permissions/requestPermission';
import * as Preferences from '@userActions/Preferences';

type MockReactNative = {
  Pressable: React.ComponentType<Record<string, unknown>>;
  Text: React.ComponentType<{children: React.ReactNode}>;
};

jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/ConfirmModal', () => {
  const RN = jest.requireActual<MockReactNative>('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      onConfirm,
    }: {
      isVisible: boolean;
      onConfirm: () => void;
    }) =>
      isVisible ? (
        <RN.Pressable accessibilityRole="button" onPress={onConfirm}>
          <RN.Text>continue</RN.Text>
        </RN.Pressable>
      ) : null,
  };
});
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@libs/Permissions/canRequestPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve(true),
}));
jest.mock('@libs/Permissions/requestPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@userActions/Preferences', () => ({
  updatePreferences: jest.fn(() => Promise.resolve()),
}));

async function goOn() {
  render(<LocationTaggingPrompt session={undefined} />);
  await act(async () => {});
  fireEvent.press(screen.getByText('continue'));
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
});

it('turns tagging on as a change by the user', async () => {
  jest.mocked(requestPermission).mockResolvedValue(true);
  await goOn();

  expect(Preferences.updatePreferences).toHaveBeenCalledWith(
    {location_prompt_seen: true, track_location_during_sessions: true},
    {isUserChange: true},
  );
});

it('leaves only the mark after a no', async () => {
  jest.mocked(requestPermission).mockResolvedValue(false);
  await goOn();

  expect(Preferences.updatePreferences).toHaveBeenCalledWith(
    {location_prompt_seen: true},
    {isUserChange: false},
  );
});

it('says so when the phone can not ask', async () => {
  jest.mocked(requestPermission).mockRejectedValue(new Error('no'));
  await goOn();

  expect(Preferences.updatePreferences).not.toHaveBeenCalled();
  expect(showAlert).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('continue')).toBeNull();
});
