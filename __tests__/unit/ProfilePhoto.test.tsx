/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The photo at the top of a profile. What this pins down: a tap opens it full
 * screen, and somebody without a photo has nothing to open; only the user's own
 * can be changed, and tapping their own missing photo starts that too; a
 * picked photo is cropped first, and is let go of when that's cancelled; the
 * new photo then shows at once, dimmed while it uploads, and stays until the
 * stored one has loaded, whichever of the two is first; a failed upload brings
 * the old photo back and says so; and nothing is picked while offline.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import showAlert from '@components/Alert';
import ProfilePhoto from '@components/ProfilePhoto';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as PhotoPicker from '@libs/PhotoPicker';
import type {PhotoCrop} from '@libs/PhotoPicker/types';
import {uploadProfilePhoto} from '@userActions/ProfilePhoto';
import ERRORS from '@src/ERRORS';

const OLD_URL = 'https://photos.test/old.jpg';
const NEW_URL = 'https://photos.test/new.jpg';
const PICKED = {uri: 'file:///picked.jpg', width: 3000, height: 3000};
const PREPARED_URI = 'file:///prepared.jpg';
const CROP = {x: 0.1, y: 0.2, width: 0.5, height: 0.5};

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
  default: () => ({text: '#000000', icon: '#999999', spinner: '#999999'}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
const mockUseNetwork = jest.fn(() => ({isOffline: false}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => mockUseNetwork(),
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/PhotoPicker', () => ({
  canTakePhoto: jest.fn(() => true),
  mustOpenOnTap: jest.fn(() => false),
  pickFromLibrary: jest.fn(),
  releasePhoto: jest.fn(),
  takePhoto: jest.fn(),
}));
jest.mock('@userActions/ProfilePhoto', () => ({uploadProfilePhoto: jest.fn()}));

jest.mock('expo-image', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    Image: ({testID, ...props}: Record<string, unknown>) => (
      <View
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...props}
        testID={testID ?? 'image'}
      />
    ),
  };
});

type StandInProps = {
  onPress?: () => void;
  interactive?: boolean;
  disabled?: boolean;
  testID?: string;
  children?: React.ReactNode;
};
jest.mock('@components/Pressable', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    PressableWithFeedback: ({
      onPress,
      interactive = true,
      disabled = false,
      testID,
      children,
    }: StandInProps) => (
      <View
        testID={testID}
        // Always a handler: without one, a press in a test climbs to the
        // component's own `onPress` and gets through.
        onPress={() => {
          if (interactive && !disabled) {
            onPress?.();
          }
        }}>
        {children}
      </View>
    ),
  };
});

type MenuProps = {
  isVisible: boolean;
  onTakePhoto: () => void;
  onChooseFromLibrary: () => void;
};
const mockMenu = jest.fn<null, [MenuProps]>(() => null);
jest.mock('@components/PhotoSourceMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => mockMenu(props),
}));

type ViewerProps = {photoUrl: string; onClose: () => void};
const mockViewer = jest.fn<null, [ViewerProps]>(() => null);
jest.mock('@components/ProfilePhoto/ProfilePhotoViewer', () => ({
  __esModule: true,
  default: (props: ViewerProps) => mockViewer(props),
}));

type CropperProps = {
  uri: string;
  onSave: (crop: PhotoCrop) => void;
  onCancel: () => void;
  onError: (error: Error) => void;
};
const mockCropper = jest.fn<null, [CropperProps]>(() => null);
jest.mock('@components/PhotoCropModal', () => ({
  __esModule: true,
  default: (props: CropperProps) => mockCropper(props),
}));

const mockedPicker = jest.mocked(PhotoPicker);
const mockedUpload = jest.mocked(uploadProfilePhoto);

/** An upload the test ends when it wants to. */
let finishUpload: () => void;
let failUpload: (error: Error) => void;

const menu = () => mockMenu.mock.calls.at(-1)?.[0];

const cropper = () => mockCropper.mock.calls.at(-1)?.[0];

/** Pick a photo from the library, which opens the crop screen. */
async function choosePhoto() {
  await act(async () => {
    menu()?.onChooseFromLibrary();
  });
}

/** Pick a photo, crop it and let the upload get going. */
async function pickPhoto() {
  await choosePhoto();
  await act(async () => cropper()?.onSave(CROP));
}

/** The stored photo, the one drawn under any preview, finishes loading. */
function loadStoredPhoto() {
  const {onLoad} = screen.getByTestId('image').props as {onLoad: () => void};
  act(() => onLoad());
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUseNetwork.mockReturnValue({isOffline: false});
  mockedPicker.canTakePhoto.mockReturnValue(true);
  mockedPicker.pickFromLibrary.mockResolvedValue({
    photos: [PICKED],
    skippedCount: 0,
  });
  mockedUpload.mockImplementation((_picked, onPrepared) => {
    onPrepared(PREPARED_URI);
    return new Promise<void>((resolve, reject) => {
      finishUpload = resolve;
      failUpload = reject;
    });
  });
});

describe('looking at a profile photo', () => {
  it('opens full screen on a tap, and closes', () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn={false} />);
    expect(mockViewer).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('profile-photo'));
    expect(mockViewer.mock.calls.at(-1)?.[0].photoUrl).toBe(OLD_URL);

    const close = mockViewer.mock.calls.at(-1)?.[0].onClose;
    mockViewer.mockClear();
    act(() => close?.());
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('offers no change on somebody else', () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn={false} />);
    expect(screen.queryByTestId('profile-photo-change')).toBeNull();
  });

  it('has nothing to open for somebody without a photo', () => {
    render(<ProfilePhoto photoUrl="" isOwn={false} />);
    expect(screen.queryByTestId('profile-photo')).toBeNull();
  });
});

describe('changing your own photo', () => {
  it('offers the camera and the library', () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    expect(menu()?.isVisible).toBe(false);
    fireEvent.press(screen.getByTestId('profile-photo-change'));
    expect(menu()?.isVisible).toBe(true);
  });

  it('goes straight to the library where there is no camera', async () => {
    mockedPicker.canTakePhoto.mockReturnValue(false);
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('profile-photo-change'));
    });
    expect(menu()?.isVisible).toBe(false);
    expect(mockedPicker.pickFromLibrary).toHaveBeenCalledWith({limit: 1});
  });

  it('starts from a tap on the missing photo too', () => {
    render(<ProfilePhoto photoUrl="" isOwn />);
    fireEvent.press(screen.getByTestId('profile-photo'));
    expect(menu()?.isVisible).toBe(true);
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('picks nothing while offline and says why', () => {
    mockUseNetwork.mockReturnValue({isOffline: true});
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    fireEvent.press(screen.getByTestId('profile-photo-change'));
    expect(showAlert).toHaveBeenCalledTimes(1);
    expect(menu()?.isVisible).toBe(false);
  });

  it('changes nothing when the picker is closed without a photo', async () => {
    mockedPicker.pickFromLibrary.mockResolvedValue({
      photos: [],
      skippedCount: 0,
    });
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await choosePhoto();
    expect(mockCropper).not.toHaveBeenCalled();
    expect(mockedUpload).not.toHaveBeenCalled();
    expect(screen.queryByTestId('profile-photo-upload')).toBeNull();
  });

  it('crops a picked photo before it uploads it', async () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await choosePhoto();
    expect(cropper()?.uri).toBe(PICKED.uri);
    expect(mockedUpload).not.toHaveBeenCalled();

    const save = cropper()?.onSave;
    mockCropper.mockClear();
    await act(async () => save?.(CROP));
    expect(mockCropper).not.toHaveBeenCalled();
    expect(mockedUpload).toHaveBeenCalledWith(
      {...PICKED, crop: CROP},
      expect.any(Function),
    );
  });

  it('keeps the old photo and lets go of the picked one on cancel', async () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await choosePhoto();
    const cancel = cropper()?.onCancel;
    mockCropper.mockClear();
    act(() => cancel?.());
    expect(mockCropper).not.toHaveBeenCalled();
    expect(mockedPicker.releasePhoto).toHaveBeenCalledWith(PICKED.uri);
    expect(mockedUpload).not.toHaveBeenCalled();
    expect(screen.queryByTestId('profile-photo-upload')).toBeNull();
  });

  it('closes the crop screen and says so when the photo cannot be read', async () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await choosePhoto();
    const fail = cropper()?.onError;
    mockCropper.mockClear();
    const error = new Error('unreadable');
    act(() => fail?.(error));
    expect(mockCropper).not.toHaveBeenCalled();
    expect(mockedPicker.releasePhoto).toHaveBeenCalledWith(PICKED.uri);
    expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
      ERRORS.IMAGE_UPLOAD.CHOICE_FAILED,
      error,
    );
  });

  it('shows the new photo at once and opens nothing until it is stored', async () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await pickPhoto();
    expect(
      (
        screen.getByTestId('profile-photo-preview').props as {
          source: {uri: string};
        }
      ).source.uri,
    ).toBe(PREPARED_URI);
    fireEvent.press(screen.getByTestId('profile-photo'));
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('keeps the new photo up until the stored one has loaded', async () => {
    const {rerender} = render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await pickPhoto();
    // The old photo loading late is no reason to take the new one away.
    loadStoredPhoto();
    await act(async () => finishUpload());
    expect(screen.getByTestId('profile-photo-preview')).toBeTruthy();

    rerender(<ProfilePhoto photoUrl={NEW_URL} isOwn />);
    expect(screen.getByTestId('profile-photo-preview')).toBeTruthy();
    loadStoredPhoto();
    expect(screen.queryByTestId('profile-photo-upload')).toBeNull();
  });

  it('lets go of it at the end when the stored one loaded first', async () => {
    const {rerender} = render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await pickPhoto();
    rerender(<ProfilePhoto photoUrl={NEW_URL} isOwn />);
    loadStoredPhoto();
    expect(screen.getByTestId('profile-photo-preview')).toBeTruthy();
    await act(async () => finishUpload());
    expect(screen.queryByTestId('profile-photo-upload')).toBeNull();
  });

  it('brings the old photo back and says so when the upload fails', async () => {
    render(<ProfilePhoto photoUrl={OLD_URL} isOwn />);
    await pickPhoto();
    const error = new Error('Image rejected');
    await act(async () => failUpload(error));
    expect(screen.queryByTestId('profile-photo-upload')).toBeNull();
    expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
      ERRORS.IMAGE_UPLOAD.UPLOAD_FAILED,
      error,
    );
  });
});
