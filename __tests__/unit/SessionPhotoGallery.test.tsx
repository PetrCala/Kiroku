/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session photo gallery's add path. What this pins down: the add tile
 * offers the camera and the library where there is a camera, and goes
 * straight to the library where there isn't; the library is asked for no
 * more than the room left; each upload has its own tile with its own retry;
 * offline, the gallery says photos need a connection instead of adding; and
 * an empty gallery invites a photo in one line.
 */
import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import SessionPhotoGallery from '@components/SessionPhotoGallery';
import useNetwork from '@hooks/useNetwork';
import useSessionPhotoUploads from '@hooks/useSessionPhotoUploads';
import * as SessionPhotoPicker from '@libs/SessionPhotoPicker';
import * as SessionPhotoUpload from '@userActions/SessionPhotoUpload';
import type {PendingSessionPhoto} from '@userActions/SessionPhotoUpload';
import CONST from '@src/CONST';
import type {SessionPhotos} from '@src/types/onyx';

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
  default: () => ({}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: jest.fn(() => ({isOffline: false})),
}));

jest.mock('@hooks/useSessionPhotoUploads', () => ({
  __esModule: true,
  default: jest.fn(() => []),
}));

jest.mock('@components/SessionPhotoGallery/useSessionPhotoUrls', () => ({
  __esModule: true,
  default: jest.fn(() => ({photos: {}, isLoading: false, hasError: false})),
}));

jest.mock('@libs/SessionPhotoPicker', () => ({
  canTakePhoto: jest.fn(() => true),
  mustOpenOnTap: jest.fn(() => false),
  pickFromLibrary: jest.fn(() =>
    Promise.resolve({photos: [{uri: 'picked'}], skippedCount: 0}),
  ),
  takePhoto: jest.fn(() =>
    Promise.resolve({photos: [{uri: 'shot'}], skippedCount: 0}),
  ),
}));

jest.mock('@userActions/SessionPhotoUpload', () => ({
  addSessionPhotos: jest.fn(),
  retrySessionPhotoUpload: jest.fn(),
  discardSessionPhotoUpload: jest.fn(),
}));

jest.mock('@userActions/SessionPhoto', () => ({
  canAddPhoto: (count: number) => count < 20,
  deleteSessionPhoto: jest.fn(),
}));

jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="icon" />};
});

jest.mock('@components/Image', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="image" />};
});

jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));

type StandInProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  children?: React.ReactNode;
};

/** What the stand-ins hand to the touchable they render. */
type TouchableProps = StandInProps & {accessibilityRole?: string};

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
      disabled,
      children,
    }: StandInProps) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}>
        {children}
      </TouchableOpacity>
    ),
  };
});

// The real menu is a modal; here it lists its items while open, and runs the
// chosen one the way the real one does once it has closed.
jest.mock('@components/PopoverMenu', () => {
  const {TouchableOpacity, Text, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({
      isVisible,
      menuItems,
      onItemSelected,
    }: {
      isVisible: boolean;
      menuItems: Array<{text: string; onSelected?: () => void}>;
      onItemSelected: (
        item: {text: string; onSelected?: () => void},
        index: number,
      ) => void;
    }) =>
      isVisible ? (
        <View testID="add-photo-menu">
          {menuItems.map((item, index) => (
            <TouchableOpacity
              key={item.text}
              accessibilityRole="button"
              onPress={() => {
                onItemSelected(item, index);
                item.onSelected?.();
              }}>
              <Text>{item.text}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null,
  };
});

const mockedUseNetwork = jest.mocked(useNetwork);
const mockedUseUploads = jest.mocked(useSessionPhotoUploads);
const mockedPicker = jest.mocked(SessionPhotoPicker);
const mockedUpload = jest.mocked(SessionPhotoUpload);

const PHOTOS: SessionPhotos = {
  p1: {path: 'a.jpg', w: 1, h: 1, added_at: 1, added_by: 'me'},
  p2: {path: 'b.jpg', w: 1, h: 1, added_at: 2, added_by: 'me'},
};

function upload(
  id: string,
  status: PendingSessionPhoto['status'],
  progress = 0,
): PendingSessionPhoto {
  return {id, sessionId: 's1', previewUri: id, status, progress};
}

function setNetwork(isOffline: boolean) {
  mockedUseNetwork.mockReturnValue({isOffline});
}

beforeEach(() => {
  jest.clearAllMocks();
  setNetwork(false);
  mockedUseUploads.mockReturnValue([]);
  mockedPicker.canTakePhoto.mockReturnValue(true);
  mockedPicker.mustOpenOnTap.mockReturnValue(false);
});

describe('adding photos', () => {
  it('offers the camera and the library, and uploads what was taken', async () => {
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    fireEvent.press(screen.getByTestId('session-add-photo'));
    expect(screen.getByText('sessionPhotos.chooseFromLibrary')).toBeTruthy();
    fireEvent.press(screen.getByText('sessionPhotos.takePhoto'));

    await waitFor(() =>
      expect(mockedUpload.addSessionPhotos).toHaveBeenCalledWith('s1', [
        {uri: 'shot'},
      ]),
    );
  });

  it('opens the picker inside the tap where the browser demands it', () => {
    mockedPicker.mustOpenOnTap.mockReturnValue(true);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    fireEvent.press(screen.getByTestId('session-add-photo'));
    fireEvent.press(screen.getByText('sessionPhotos.chooseFromLibrary'));

    // Once, from the press itself: the menu's hide callback opens nothing.
    expect(mockedPicker.pickFromLibrary).toHaveBeenCalledTimes(1);
    expect(mockedPicker.takePhoto).not.toHaveBeenCalled();
  });

  it('asks the library for no more than the room left', async () => {
    mockedUseUploads.mockReturnValue([
      upload('u1', CONST.SESSION_PHOTO_UPLOAD.STATUS.UPLOADING),
    ]);
    render(<SessionPhotoGallery sessionId="s1" photos={PHOTOS} />);

    fireEvent.press(screen.getByTestId('session-add-photo'));
    fireEvent.press(screen.getByText('sessionPhotos.chooseFromLibrary'));

    // 20 photos a session, 2 stored, 1 still uploading.
    expect(mockedPicker.pickFromLibrary).toHaveBeenCalledWith(17);
    await waitFor(() =>
      expect(mockedUpload.addSessionPhotos).toHaveBeenCalledWith('s1', [
        {uri: 'picked'},
      ]),
    );
  });

  it('goes straight to the library where there is no camera to offer', () => {
    mockedPicker.canTakePhoto.mockReturnValue(false);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    fireEvent.press(screen.getByTestId('session-add-photo'));

    expect(screen.queryByTestId('add-photo-menu')).toBeNull();
    expect(mockedPicker.pickFromLibrary).toHaveBeenCalledWith(20);
  });

  it('owns up to photos that did not fit', async () => {
    mockedPicker.canTakePhoto.mockReturnValue(false);
    mockedPicker.pickFromLibrary.mockResolvedValueOnce({
      photos: [{uri: 'picked'}],
      skippedCount: 3,
    });
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    fireEvent.press(screen.getByTestId('session-add-photo'));

    expect(
      await screen.findByText('sessionPhotos.skipped:{"limit":20}'),
    ).toBeTruthy();
  });

  it('has no add tile on a full session', () => {
    const full: SessionPhotos = Object.fromEntries(
      Array.from({length: CONST.SESSION_PHOTO_LIMIT}, (_, i) => [
        `p${i}`,
        {path: `${i}.jpg`, w: 1, h: 1, added_at: i, added_by: 'me'},
      ]),
    );
    render(<SessionPhotoGallery sessionId="s1" photos={full} />);

    expect(screen.queryByTestId('session-add-photo')).toBeNull();
    expect(
      screen.getByText('sessionPhotos.limitReached:{"limit":20}'),
    ).toBeTruthy();
  });

  it("cannot add to a friend's session", () => {
    render(
      <SessionPhotoGallery sessionId="s1" photos={PHOTOS} ownerID="friend" />,
    );

    expect(screen.queryByTestId('session-add-photo')).toBeNull();
    expect(screen.queryByTestId('session-photos-empty-invite')).toBeNull();
  });
});

describe('an empty gallery', () => {
  it('invites a photo in one line', () => {
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    expect(screen.getByText('sessionPhotos.emptyInvite')).toBeTruthy();
  });

  it('stops inviting once a photo is on its way', () => {
    mockedUseUploads.mockReturnValue([
      upload('u1', CONST.SESSION_PHOTO_UPLOAD.STATUS.WAITING),
    ]);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    expect(screen.queryByTestId('session-photos-empty-invite')).toBeNull();
  });
});

describe('uploads', () => {
  it('shows each upload as its own tile with its own progress', () => {
    mockedUseUploads.mockReturnValue([
      upload('u1', CONST.SESSION_PHOTO_UPLOAD.STATUS.UPLOADING, 0.4),
      upload('u2', CONST.SESSION_PHOTO_UPLOAD.STATUS.WAITING),
    ]);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    expect(screen.getAllByTestId('session-photo-upload')).toHaveLength(2);
    expect(
      screen.getByLabelText('sessionPhotos.uploadingPhoto:{"percent":40}'),
    ).toBeTruthy();
    expect(screen.getByLabelText('sessionPhotos.waitingPhoto')).toBeTruthy();
  });

  it('retries a failed upload on a tap and drops it from the corner', () => {
    mockedUseUploads.mockReturnValue([
      upload('u1', CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED),
    ]);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    expect(
      screen.getByText('sessionPhotos.uploadFailed:{"count":1}'),
    ).toBeTruthy();
    fireEvent.press(screen.getByLabelText('sessionPhotos.retryUpload'));
    expect(mockedUpload.retrySessionPhotoUpload).toHaveBeenCalledWith('u1');
    fireEvent.press(screen.getByTestId('session-photo-upload-discard'));
    expect(mockedUpload.discardSessionPhotoUpload).toHaveBeenCalledWith('u1');
  });
});

describe('offline', () => {
  it('says photos need a connection and adds nothing', () => {
    setNetwork(true);
    mockedUseUploads.mockReturnValue([
      upload('u1', CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED),
    ]);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    expect(screen.getByText('sessionPhotos.offline')).toBeTruthy();
    expect(screen.queryByTestId('session-photos-empty-invite')).toBeNull();

    fireEvent.press(screen.getByTestId('session-add-photo'));
    fireEvent.press(screen.getByLabelText('sessionPhotos.retryUpload'));
    expect(screen.queryByTestId('add-photo-menu')).toBeNull();
    expect(mockedPicker.pickFromLibrary).not.toHaveBeenCalled();
    expect(mockedUpload.retrySessionPhotoUpload).not.toHaveBeenCalled();
  });
});
