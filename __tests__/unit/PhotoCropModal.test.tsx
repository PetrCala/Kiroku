/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The screen a profile photo is cropped on. What this pins down: nothing can be
 * saved before the photo has been read, saving hands over the part under the
 * circle, a drag moves that part and can't take it past the photo's edge, and a
 * photo that can't be read is reported.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {State} from 'react-native-gesture-handler';
import type {PanGesture} from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import PhotoCropModal from '@components/PhotoCropModal';
import type {PhotoCrop} from '@libs/PhotoPicker/types';

// The stage animates on the UI thread, which a test doesn't have.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'iOS',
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
  default: () => ({white: '#FFFFFF', black: '#000000'}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 332, windowHeight: 600}),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/PhotoModal', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));

type StandInProps = {
  onPress?: () => void;
  isDisabled?: boolean;
  testID?: string;
};
const mockButton = ({onPress, isDisabled = false, testID}: StandInProps) => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return <View testID={testID} onPress={() => !isDisabled && onPress?.()} />;
};
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: (props: StandInProps) => mockButton(props),
}));
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: (props: StandInProps) => mockButton(props),
}));

type LoadOptions = {onError: (error: Error) => void};
const mockUseImage = jest.fn<unknown, [string, LoadOptions]>();
jest.mock('expo-image', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    Image: ({testID}: {testID?: string}) => <View testID={testID} />,
    useImage: (uri: string, options: LoadOptions) => mockUseImage(uri, options),
  };
});

const URI = 'file:///picked.jpg';
/** The window's 332 leaves a circle 300 wide, which this covers at 400 x 300. */
const LANDSCAPE = {width: 4000, height: 3000};

const onSave = jest.fn<void, [PhotoCrop]>();
const onCancel = jest.fn();
const onError = jest.fn();

function renderModal() {
  render(
    <PhotoCropModal
      uri={URI}
      onSave={onSave}
      onCancel={onCancel}
      onError={onError}
    />,
  );
}

function dragBy(x: number, y: number) {
  act(() =>
    fireGestureHandler<PanGesture>(getByGestureTestId('photo-crop-pan'), [
      {state: State.BEGAN, translationX: 0, translationY: 0},
      {state: State.ACTIVE, translationX: 0, translationY: 0},
      {translationX: x, translationY: y},
      {state: State.END, translationX: x, translationY: y},
    ]),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseImage.mockReturnValue(LANDSCAPE);
});

it('saves nothing until the photo has been read', () => {
  mockUseImage.mockReturnValue(null);
  renderModal();
  expect(screen.queryByTestId('photo-crop-image')).toBeNull();
  fireEvent.press(screen.getByTestId('photo-crop-save'));
  expect(onSave).not.toHaveBeenCalled();
});

it('saves the middle of a photo that was left alone', () => {
  renderModal();
  expect(screen.getByTestId('photo-crop-image')).toBeTruthy();
  fireEvent.press(screen.getByTestId('photo-crop-save'));
  expect(onSave).toHaveBeenCalledWith({
    x: 0.125,
    y: 0,
    width: 0.75,
    height: 1,
  });
});

it('saves the part the photo was dragged to', () => {
  renderModal();
  dragBy(-20, 0);
  fireEvent.press(screen.getByTestId('photo-crop-save'));
  expect(onSave.mock.calls[0][0].x).toBeCloseTo(70 / 400);
});

it("stops at the photo's edge however far it was dragged", () => {
  renderModal();
  dragBy(400, 250);
  fireEvent.press(screen.getByTestId('photo-crop-save'));
  expect(onSave).toHaveBeenCalledWith({x: 0, y: 0, width: 0.75, height: 1});
});

it('closes without saving', () => {
  renderModal();
  fireEvent.press(screen.getByTestId('photo-crop-cancel'));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onSave).not.toHaveBeenCalled();
});

it('reports a photo that cannot be read', () => {
  mockUseImage.mockReturnValue(null);
  renderModal();
  const error = new Error('unreadable');
  mockUseImage.mock.calls[0][1].onError(error);
  expect(onError).toHaveBeenCalledWith(error);
});
