/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session photo gallery's add path. What this pins down: the add tile
 * offers the camera and the library where there is a camera, and goes
 * straight to the library where there isn't; the library is asked for no
 * more than the room left; each upload has its own tile with its own retry;
 * offline, the gallery says photos need a connection instead of adding; an
 * empty gallery invites a photo in one line; and a tap on a photo opens the
 * viewer when the page hands over the session's number, or asks to remove the
 * photo when it doesn't. A stored photo is cached by its path, so a fresh url
 * doesn't download it again. And how many fit while Kiroku Plus is on.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import SessionPhotoGallery from '@components/SessionPhotoGallery';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoViewerProps} from '@components/SessionPhotoViewer/types';
import useNetwork from '@hooks/useNetwork';
import useSessionPhotoUploads from '@hooks/useSessionPhotoUploads';
import type {SessionNumbers} from '@libs/SessionNumbers';
import * as SessionPhotoPicker from '@libs/SessionPhotoPicker';
import * as SessionPhotoUpload from '@userActions/SessionPhotoUpload';
import type {PendingSessionPhoto} from '@userActions/SessionPhotoUpload';
import CONST from '@src/CONST';
import type {SessionPhotos, SignedSessionPhotos} from '@src/types/onyx';
import {buildPlus} from '../utils/plusFixtures';
import type {PlusFixtures} from '../utils/plusFixtures';

// The plan is off unless a test says otherwise.
let mockPlus = buildPlus({isPlanOn: false});
jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockPlus,
}));
jest.mock(
  '@components/PlusLimitSheet',
  () =>
    jest.requireActual<PlusFixtures>('../utils/plusFixtures').limitSheetMock,
);
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));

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

type TileImageProps = {
  source: {uri: string; cacheKey?: string};
  cachePolicy?: string;
};

const mockImage = jest.fn<null, [TileImageProps]>(() => null);
jest.mock('expo-image', () => ({
  Image: (props: TileImageProps) => mockImage(props),
}));

jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: ({isVisible}: {isVisible: boolean}) => {
    const {View} = require('react-native') as {
      View: React.ComponentType<{testID?: string}>;
    };
    return isVisible ? <View testID="remove-confirm" /> : null;
  },
}));

// The viewer has its own tests; here it's what the gallery opens it with.
const mockViewer = jest.fn<null, [SessionPhotoViewerProps]>(() => null);
jest.mock('@components/SessionPhotoViewer', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: (props: SessionPhotoViewerProps) => {
      mockViewer(props);
      return <View testID="viewer" />;
    },
  };
});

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
const mockedUseUrls = jest.mocked(useSessionPhotoUrls);
const mockedUseUploads = jest.mocked(useSessionPhotoUploads);
const mockedPicker = jest.mocked(SessionPhotoPicker);
const mockedUpload = jest.mocked(SessionPhotoUpload);

const PHOTOS: SessionPhotos = {
  p1: {path: 'a.jpg', w: 1, h: 1, added_at: 1, added_by: 'me'},
  p2: {path: 'b.jpg', w: 1, h: 1, added_at: 2, added_by: 'me'},
};

function buildPhotos(count: number): SessionPhotos {
  return Object.fromEntries(
    Array.from({length: count}, (_, i) => [
      `p${i}`,
      {path: `${i}.jpg`, w: 1, h: 1, added_at: i, added_by: 'me'},
    ]),
  );
}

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
  mockPlus = buildPlus({isPlanOn: false});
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
    render(
      <SessionPhotoGallery
        sessionId="s1"
        photos={buildPhotos(CONST.SESSION_PHOTO_LIMIT)}
      />,
    );

    expect(screen.queryByTestId('session-add-photo')).toBeNull();
    expect(
      screen.getByText('sessionPhotos.limitReached:{"limit":20}'),
    ).toBeTruthy();
  });
});

describe('with Kiroku Plus on', () => {
  const {free, plus} = buildPlus().plan.features.SESSION_PHOTOS;
  const failed: PendingSessionPhoto = {
    ...upload('u1', CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED),
    limitRefusal: {feature: 'SESSION_PHOTOS', limit: 7},
  };

  it('keeps the add tile at the limit, and the sheet says why', () => {
    mockPlus = buildPlus();
    render(<SessionPhotoGallery sessionId="s1" photos={buildPhotos(free)} />);
    expect(screen.queryByTestId('session-photos-status')).toBeNull();

    fireEvent.press(screen.getByTestId('session-add-photo'));
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent(
      `SESSION_PHOTOS ${free}`,
    );
    expect(screen.queryByTestId('add-photo-menu')).toBeNull();
  });

  it('lets somebody with Plus add up to its limit', () => {
    mockPlus = buildPlus({hasPlus: true});
    mockedPicker.canTakePhoto.mockReturnValue(false);
    const {rerender} = render(
      <SessionPhotoGallery sessionId="s1" photos={buildPhotos(free)} />,
    );
    fireEvent.press(screen.getByTestId('session-add-photo'));
    expect(mockedPicker.pickFromLibrary).toHaveBeenCalledWith(plus - free);

    rerender(<SessionPhotoGallery sessionId="s1" photos={buildPhotos(plus)} />);
    expect(screen.queryByTestId('session-add-photo')).toBeNull();
    expect(
      screen.getByText(`sessionPhotos.limitReached:{"limit":${plus}}`),
    ).toBeTruthy();
  });

  it('shows and removes every photo when there are more than fit', () => {
    mockPlus = buildPlus();
    const count = free + 5;
    const photos = buildPhotos(count);
    mockedUseUrls.mockReturnValue({
      photos: Object.fromEntries(
        Object.entries(photos).map(([id, photo]) => [
          id,
          {...photo, card: undefined, url: photo.path, expires_at: 1},
        ]),
      ),
      isLoading: false,
      hasError: false,
      refresh: jest.fn(),
    });
    render(<SessionPhotoGallery sessionId="s1" photos={photos} />);
    expect(screen.getAllByLabelText(/^sessionPhotos\.photo:/)).toHaveLength(
      count,
    );
    fireEvent.press(screen.getAllByLabelText(/^sessionPhotos\.photo:/)[0]);
    expect(screen.getByTestId('remove-confirm')).toBeTruthy();
  });

  it('says so when the server found no room for a photo', () => {
    mockPlus = buildPlus();
    mockedUseUploads.mockReturnValue([failed]);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);
    fireEvent.press(screen.getByLabelText('sessionPhotos.retryUpload'));
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent(
      'SESSION_PHOTOS 7',
    );
    expect(mockedUpload.retrySessionPhotoUpload).not.toHaveBeenCalled();
  });

  it('just tries again when there is nothing to sell', () => {
    mockPlus = buildPlus({hasPlus: true, hasServerPlus: false});
    mockedUseUploads.mockReturnValue([failed]);
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);
    fireEvent.press(screen.getByLabelText('sessionPhotos.retryUpload'));
    expect(screen.queryByTestId('limit-sheet')).toBeNull();
    expect(mockedUpload.retrySessionPhotoUpload).toHaveBeenCalledWith('u1');
  });
});

describe('an empty gallery', () => {
  it('shows only the add tile, with no text', () => {
    render(<SessionPhotoGallery sessionId="s1" photos={undefined} />);

    expect(screen.getByTestId('session-add-photo')).toBeTruthy();
    expect(screen.queryByTestId('session-photos-status')).toBeNull();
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

    fireEvent.press(screen.getByTestId('session-add-photo'));
    fireEvent.press(screen.getByLabelText('sessionPhotos.retryUpload'));
    expect(screen.queryByTestId('add-photo-menu')).toBeNull();
    expect(mockedPicker.pickFromLibrary).not.toHaveBeenCalled();
    expect(mockedUpload.retrySessionPhotoUpload).not.toHaveBeenCalled();
  });
});

describe('a tap on a photo', () => {
  const NUMBERS: SessionNumbers = {
    units: 4,
    unitsColor: '#123456',
    isBlackout: false,
    isLive: false,
    durationMs: 3_600_000,
    drinkCounts: [],
    drinkBlocks: [],
  };
  const signed = (path: string, addedAt: number) => ({
    path,
    w: 4,
    h: 3,
    added_at: addedAt,
    added_by: 'me',
    url: `https://photos.example.test/${path}`,
    expires_at: Date.now() + 60_000,
  });
  // Listed newest first, to show the gallery and the viewer agree on the order.
  const SIGNED: SignedSessionPhotos = {
    p2: signed('b.jpg', 2),
    p1: signed('a.jpg', 1),
  };
  const refresh = jest.fn();
  const tile = (index: number) =>
    screen.getByLabelText(
      `sessionPhotos.photo:${JSON.stringify({index, count: 2})}`,
    );
  const viewerProps = () => mockViewer.mock.lastCall?.[0];

  beforeEach(() => {
    mockedUseUrls.mockReturnValue({
      photos: SIGNED,
      isLoading: false,
      hasError: false,
      refresh,
    });
  });

  it('opens the viewer at that photo when the page hands over the number', () => {
    render(
      <SessionPhotoGallery
        sessionId="s1"
        photos={PHOTOS}
        viewerNumbers={NUMBERS}
      />,
    );
    expect(mockViewer).not.toHaveBeenCalled();
    expect(screen.queryByTestId('session-photo-tile-action')).toBeNull();

    fireEvent.press(tile(2));
    expect(viewerProps()).toEqual(
      expect.objectContaining({
        initialIndex: 1,
        sessionId: 's1',
        numbers: NUMBERS,
        photos: [
          expect.objectContaining({id: 'p1', url: SIGNED.p1.url}),
          expect.objectContaining({id: 'p2', url: SIGNED.p2.url}),
        ],
      }),
    );
    // Removing is in the viewer now, not on the tap.
    expect(screen.queryByTestId('remove-confirm')).toBeNull();
  });

  it('fetches the urls again once per url the viewer cannot load, and closes', () => {
    const {rerender} = render(
      <SessionPhotoGallery
        sessionId="s1"
        photos={PHOTOS}
        viewerNumbers={NUMBERS}
      />,
    );
    fireEvent.press(tile(1));
    act(() => {
      viewerProps()?.onPhotoLoadError?.('p1');
      viewerProps()?.onPhotoLoadError?.('p1');
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    // The fresh url, once it expires as well, gets a fetch of its own.
    mockedUseUrls.mockReturnValue({
      photos: {
        ...SIGNED,
        p1: {...SIGNED.p1, url: 'https://photos.example.test/a2'},
      },
      isLoading: false,
      hasError: false,
      refresh,
    });
    rerender(
      <SessionPhotoGallery
        sessionId="s1"
        photos={PHOTOS}
        viewerNumbers={NUMBERS}
      />,
    );
    act(() => viewerProps()?.onPhotoLoadError?.('p1'));
    expect(refresh).toHaveBeenCalledTimes(2);

    act(() => viewerProps()?.onClose());
    expect(screen.queryByTestId('viewer')).toBeNull();
  });

  it('asks to remove the photo without the number', () => {
    render(<SessionPhotoGallery sessionId="s1" photos={PHOTOS} />);
    expect(screen.getAllByTestId('session-photo-tile-action')).toHaveLength(2);
    fireEvent.press(tile(1));
    expect(screen.getByTestId('remove-confirm')).toBeTruthy();
    expect(mockViewer).not.toHaveBeenCalled();
  });

  it('caches each stored photo by its path, not its signed url', () => {
    render(<SessionPhotoGallery sessionId="s1" photos={PHOTOS} />);

    expect(mockImage.mock.calls.map(([props]) => props)).toEqual(
      [SIGNED.p1, SIGNED.p2].map(({url, path}) =>
        expect.objectContaining({
          source: {uri: url, cacheKey: path},
          cachePolicy: 'memory-disk',
        }),
      ),
    );
  });
});

describe('with the urls handed over by the page', () => {
  const signed = (path: string, addedAt: number) => ({
    path,
    w: 4,
    h: 3,
    added_at: addedAt,
    added_by: 'me',
    url: `https://photos.example.test/${path}`,
    expires_at: Date.now() + 60_000,
  });
  const refresh = jest.fn();
  const photoUrls = {
    photos: {p1: signed('a.jpg', 1), p2: signed('b.jpg', 2)},
    isLoading: false,
    hasError: false,
    refresh,
  };
  const NUMBERS: SessionNumbers = {
    units: 4,
    unitsColor: '#123456',
    isBlackout: false,
    isLive: false,
    durationMs: 3_600_000,
    drinkCounts: [],
    drinkBlocks: [],
  };

  it('asks for none itself, and shows the ones it was given', () => {
    render(
      <SessionPhotoGallery
        sessionId="s1"
        photos={PHOTOS}
        photoUrls={photoUrls}
      />,
    );

    // With no session to ask for, the hook fetches nothing.
    expect(mockedUseUrls).toHaveBeenCalled();
    expect(mockedUseUrls.mock.calls.every(([sessionId]) => !sessionId)).toBe(
      true,
    );
    expect(
      screen.getByLabelText(
        `sessionPhotos.photo:${JSON.stringify({index: 2, count: 2})}`,
      ),
    ).toBeTruthy();
  });

  it('shows the placeholder and the error the page has for them', () => {
    render(
      <SessionPhotoGallery
        sessionId="s1"
        photos={PHOTOS}
        photoUrls={{...photoUrls, photos: {}, hasError: true}}
      />,
    );

    expect(screen.getByTestId('session-photos-status')).toHaveTextContent(
      'sessionPhotos.error.load',
    );
  });

  it("gets new urls from the page when the viewer can't load one", () => {
    render(
      <SessionPhotoGallery
        sessionId="s1"
        photos={PHOTOS}
        photoUrls={photoUrls}
        viewerNumbers={NUMBERS}
      />,
    );
    fireEvent.press(
      screen.getByLabelText(
        `sessionPhotos.photo:${JSON.stringify({index: 1, count: 2})}`,
      ),
    );

    act(() => mockViewer.mock.lastCall?.[0].onPhotoLoadError?.('p1'));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('asks for them itself when the page hands none over, as it always did', () => {
    render(<SessionPhotoGallery sessionId="s1" photos={PHOTOS} />);

    expect(mockedUseUrls).toHaveBeenLastCalledWith('s1', PHOTOS, undefined);
  });
});

describe('a second tap right after a failed upload was dropped', () => {
  const {FAILED} = CONST.SESSION_PHOTO_UPLOAD.STATUS;
  let clock = 0;
  let clockSpy: jest.SpyInstance;
  beforeEach(() => {
    clock = 0;
    clockSpy = jest.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => clockSpy.mockRestore());

  it.each([120, 250])('keeps the next one, %i ms', gap => {
    const discardFirst = () =>
      fireEvent.press(screen.getAllByTestId('session-photo-upload-discard')[0]);
    mockedUseUploads.mockReturnValue([
      upload('u1', FAILED),
      upload('u2', FAILED),
    ]);
    const gallery = () => (
      <SessionPhotoGallery sessionId="s1" photos={PHOTOS} />
    );
    const view = render(gallery());

    discardFirst();
    expect(mockedUpload.discardSessionPhotoUpload).toHaveBeenCalledWith('u1');
    mockedUseUploads.mockReturnValue([upload('u2', FAILED)]);
    view.rerender(gallery());

    clock = gap;
    discardFirst();
    expect(mockedUpload.discardSessionPhotoUpload).toHaveBeenCalledTimes(1);

    clock = 450;
    discardFirst();
    expect(mockedUpload.discardSessionPhotoUpload).toHaveBeenLastCalledWith(
      'u2',
    );
  });
});
