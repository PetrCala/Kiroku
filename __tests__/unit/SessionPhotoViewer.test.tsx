/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The full-screen photo viewer (docs/session-feed.md, 8.8). What this pins
 * down: it opens at the photo it was given and counts "2 of 3", with no count
 * for a single photo; its "..." removes the user's own photo after the usual
 * confirmation, and reports a friend's, closing first so the report screen
 * isn't left under it; it closes once its last photo is gone; it draws the
 * number it was handed on the photo, never one of its own; a photo that can't
 * load says so and gets another try with a fresh url; and a photo dragged down
 * and let go of closes the viewer, which on iOS then goes without the modal's
 * own fade, so the screen underneath takes touches at once; and for photos of
 * several people's sessions it tells which one is on screen, draws whose it is,
 * and removes from the session it's handed for that one.
 */
import React from 'react';
import {View as NativeView} from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import {State} from 'react-native-gesture-handler';
import type {PanGesture} from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import type {SessionPhotoViewerPhoto} from '@components/SessionPhotoViewer';
import type {SessionNumberBlockProps} from '@components/SessionNumberBlock';
import getPlatform from '@libs/getPlatform';
import getReleaseVelocity from '@libs/getReleaseVelocity';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionNumbers} from '@libs/SessionNumbers';
import * as SessionPhotoActions from '@userActions/SessionPhoto';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

// The stage animates on the UI thread, which a test doesn't have.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);

jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'iOS'),
}));

// The speed as the gesture has it, unless a test says otherwise.
jest.mock('@libs/getReleaseVelocity', () => ({
  __esModule: true,
  default: jest.fn((velocity: number) => velocity),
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
  default: () => ({white: '#FFFFFF', icon: '#999999'}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

jest.mock('@userActions/SessionPhoto', () => ({
  deleteSessionPhoto: jest.fn(),
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

jest.mock('@components/CustomStatusBarAndBackground', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('expo-image', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    Image: ({
      source,
      onLoad,
      onError,
    }: {
      source: {uri: string};
      onLoad?: () => void;
      onError?: () => void;
    }) => (
      <View
        testID={`image-${source.uri}`}
        source={source}
        onLoad={onLoad}
        onError={onError}
      />
    ),
  };
});

// The props are what's checked; the block itself has its own tests.
const mockNumberBlock = jest.fn<null, [SessionNumberBlockProps]>(() => null);
jest.mock('@components/SessionNumberBlock', () => ({
  __esModule: true,
  default: (props: SessionNumberBlockProps) => mockNumberBlock(props),
}));

type StandInProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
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
      children,
    }: StandInProps) => (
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
        <View testID="viewer-menu">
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

jest.mock('@components/ConfirmModal', () => {
  const {TouchableOpacity, Text} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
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
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onConfirm}
          testID="confirm-removal">
          <Text>confirm</Text>
        </TouchableOpacity>
      ) : null,
  };
});

const mockedNavigation = jest.mocked(Navigation);
const mockedGetPlatform = jest.mocked(getPlatform);
const mockedPhotoActions = jest.mocked(SessionPhotoActions);

const NUMBERS: SessionNumbers = {
  units: 4.5,
  unitsColor: '#FFDD00',
  isBlackout: false,
  isLive: false,
  durationMs: 3_600_000,
  drinkCounts: [{key: 'beer', count: 3}],
  drinkBlocks: [],
};

function photo(id: string): SessionPhotoViewerPhoto {
  return {id, path: `photos/${id}.jpg`, w: 800, h: 600, url: `https://u/${id}`};
}

const THREE_PHOTOS = [photo('p1'), photo('p2'), photo('p3')];

function renderViewer(
  props: Partial<React.ComponentProps<typeof SessionPhotoViewer>> = {},
) {
  const onClose = jest.fn();
  const utils = render(
    <SessionPhotoViewer
      photos={THREE_PHOTOS}
      initialIndex={0}
      sessionId="s1"
      numbers={NUMBERS}
      onClose={onClose}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
    />,
  );
  return {...utils, onClose};
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('opening', () => {
  it('opens at the photo it was given and counts it', () => {
    renderViewer({initialIndex: 1});

    expect(
      screen.getByTestId('session-photo-viewer-count').props.children,
    ).toBe('sessionPhotos.viewer.count:{"index":2,"count":3}');
  });

  it('shows no count for a single photo', () => {
    renderViewer({photos: [photo('p1')]});

    expect(screen.queryByTestId('session-photo-viewer-count')).toBeNull();
  });

  it('turns to the next photo for a screen reader', async () => {
    renderViewer();

    fireEvent(
      screen.getByTestId('session-photo-viewer-stage'),
      'accessibilityAction',
      {nativeEvent: {actionName: 'increment'}},
    );

    // The count follows once the slide has finished.
    await waitFor(() =>
      expect(
        screen.getByTestId('session-photo-viewer-count').props.children,
      ).toBe('sessionPhotos.viewer.count:{"index":2,"count":3}'),
    );
  });

  it('draws the number it was handed, on the photo', () => {
    renderViewer();

    expect(mockNumberBlock).toHaveBeenCalledWith(
      expect.objectContaining({numbers: NUMBERS, isOnPhoto: true}),
    );
  });

  it('closes from the close button', () => {
    const {onClose} = renderViewer();

    fireEvent.press(screen.getByTestId('session-photo-viewer-close'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the menu on your own photo', () => {
  it('removes the photo on screen after the confirmation', () => {
    renderViewer({initialIndex: 2});

    fireEvent.press(screen.getByTestId('session-photo-viewer-more'));
    expect(screen.queryByText('sessionPhotos.report')).toBeNull();
    fireEvent.press(screen.getByText('sessionPhotos.remove'));
    expect(mockedPhotoActions.deleteSessionPhoto).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('confirm-removal'));

    expect(mockedPhotoActions.deleteSessionPhoto).toHaveBeenCalledWith(
      's1',
      'p3',
    );
  });

  it('closes once the last photo is gone', () => {
    const {onClose, rerender} = renderViewer({photos: [photo('p1')]});

    rerender(
      <SessionPhotoViewer
        photos={[]}
        initialIndex={0}
        sessionId="s1"
        numbers={NUMBERS}
        onClose={onClose}
      />,
    );

    expect(onClose).toHaveBeenCalled();
  });
});

describe("photos of several people's sessions", () => {
  const turnToNext = () =>
    fireEvent(
      screen.getByTestId('session-photo-viewer-stage'),
      'accessibilityAction',
      {nativeEvent: {actionName: 'increment'}},
    );

  it('tells which photo is on screen once it has turned to another', async () => {
    const onIndexChange = jest.fn();
    renderViewer({onIndexChange});
    expect(onIndexChange).not.toHaveBeenCalled();

    turnToNext();

    await waitFor(() => expect(onIndexChange).toHaveBeenCalledWith(1));
    expect(onIndexChange).toHaveBeenCalledTimes(1);
    expect(
      screen.getByTestId('session-photo-viewer-count').props.children,
    ).toBe('sessionPhotos.viewer.count:{"index":2,"count":3}');
  });

  it('draws whose the photo is when it is handed that, and nothing otherwise', () => {
    const {rerender, onClose} = renderViewer();
    expect(screen.queryByTestId('viewer-owner')).toBeNull();

    rerender(
      <SessionPhotoViewer
        photos={THREE_PHOTOS}
        initialIndex={0}
        sessionId="s1"
        numbers={NUMBERS}
        owner={<NativeView testID="viewer-owner" />}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('viewer-owner')).toBeTruthy();
  });

  it('removes from the session it is handed for the photo on screen', async () => {
    const {rerender, onClose} = renderViewer();
    turnToNext();
    await waitFor(() =>
      expect(
        screen.getByTestId('session-photo-viewer-count').props.children,
      ).toBe('sessionPhotos.viewer.count:{"index":2,"count":3}'),
    );
    // Whoever opened it follows the photo with that photo's session.
    rerender(
      <SessionPhotoViewer
        photos={THREE_PHOTOS}
        initialIndex={0}
        sessionId="s2"
        numbers={{...NUMBERS, units: 9}}
        onClose={onClose}
      />,
    );

    fireEvent.press(screen.getByTestId('session-photo-viewer-more'));
    fireEvent.press(screen.getByText('sessionPhotos.remove'));
    fireEvent.press(screen.getByTestId('confirm-removal'));

    expect(mockedPhotoActions.deleteSessionPhoto).toHaveBeenCalledWith(
      's2',
      'p2',
    );
    expect(mockNumberBlock).toHaveBeenLastCalledWith(
      expect.objectContaining({numbers: expect.objectContaining({units: 9})}),
    );
  });
});

describe("the menu on a friend's photo", () => {
  it('reports the photo on screen, closing the viewer first', () => {
    const {onClose} = renderViewer({initialIndex: 1, ownerID: 'friend'});

    fireEvent.press(screen.getByTestId('session-photo-viewer-more'));
    expect(screen.queryByText('sessionPhotos.remove')).toBeNull();
    fireEvent.press(screen.getByText('sessionPhotos.report'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockedNavigation.navigate).toHaveBeenCalledWith(
      ROUTES.PROFILE_REPORT_USER.getRoute('friend', 'photos/p2.jpg'),
    );
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(
      mockedNavigation.navigate.mock.invocationCallOrder[0],
    );
    expect(mockedPhotoActions.deleteSessionPhoto).not.toHaveBeenCalled();
  });
});

describe('a photo that cannot load', () => {
  it('says so, asks for a fresh url, and tries that one', () => {
    const onPhotoLoadError = jest.fn();
    const viewer = (photos: SessionPhotoViewerPhoto[]) => (
      <SessionPhotoViewer
        photos={photos}
        initialIndex={0}
        sessionId="s1"
        numbers={NUMBERS}
        onPhotoLoadError={onPhotoLoadError}
        onClose={jest.fn()}
      />
    );
    const {rerender} = render(viewer(THREE_PHOTOS));
    expect(screen.queryByTestId('session-photo-viewer-failed')).toBeNull();

    fireEvent(screen.getByTestId('image-https://u/p1'), 'error');
    expect(screen.getByTestId('session-photo-viewer-failed')).toBeTruthy();
    expect(onPhotoLoadError).toHaveBeenCalledWith('p1');

    rerender(
      viewer([
        {...photo('p1'), url: 'https://u/p1-fresh'},
        photo('p2'),
        photo('p3'),
      ]),
    );
    expect(screen.queryByTestId('session-photo-viewer-failed')).toBeNull();
    expect(screen.getByTestId('image-https://u/p1-fresh')).toBeTruthy();
  });
});

describe('a photo whose smaller file is on the device already', () => {
  const placeholder = {url: 'https://u/card/p1', path: 'photos/card/p1.webp'};
  const images = () =>
    screen
      .getAllByTestId(/^image-/)
      .map(({props}) => props.source as {uri: string; cacheKey: string});

  it('draws that file under the photo, each under its own path', () => {
    renderViewer({photos: [{...photo('p1'), placeholder}, photo('p2')]});

    // Earlier in the tree is further back: the photo covers it once it's in.
    expect(images()).toEqual([
      {uri: 'https://u/card/p1', cacheKey: 'photos/card/p1.webp'},
      {uri: 'https://u/p1', cacheKey: 'photos/p1.jpg'},
      {uri: 'https://u/p2', cacheKey: 'photos/p2.jpg'},
    ]);
  });

  it('leaves it there once the photo has loaded, so nothing flashes in between', () => {
    renderViewer({photos: [{...photo('p1'), placeholder}]});

    fireEvent(screen.getByTestId('image-https://u/p1'), 'load');
    expect(images()).toEqual([
      {uri: 'https://u/card/p1', cacheKey: 'photos/card/p1.webp'},
      {uri: 'https://u/p1', cacheKey: 'photos/p1.jpg'},
    ]);
  });

  it("still asks for a fresh url when the photo itself can't load", () => {
    const onPhotoLoadError = jest.fn();
    renderViewer({
      photos: [{...photo('p1'), placeholder}],
      onPhotoLoadError,
    });

    fireEvent(screen.getByTestId('image-https://u/p1'), 'error');
    expect(onPhotoLoadError).toHaveBeenCalledWith('p1');
    expect(screen.getByTestId('image-https://u/card/p1')).toBeTruthy();
  });
});

describe('dragging the photo down', () => {
  /** A fast drag down, let go of far below where it started if not told otherwise. */
  function dragDown(distance = 180) {
    act(() => {
      fireGestureHandler<PanGesture>(
        getByGestureTestId('session-photo-viewer-pan'),
        [
          // The test helper drags sideways unless told otherwise.
          {state: State.BEGAN, translationX: 0, translationY: 0},
          {state: State.ACTIVE, translationX: 0, translationY: 40},
          {translationX: 0, translationY: distance, velocityY: 1500},
          {
            state: State.END,
            translationX: 0,
            translationY: distance,
            velocityY: 1500,
          },
        ],
      );
    });
  }

  afterEach(() => {
    mockedGetPlatform.mockReturnValue(CONST.PLATFORM.IOS);
  });

  it('closes the viewer, on iOS without the fade that kept the touches', async () => {
    const {onClose} = renderViewer();
    expect(screen.getByTestId('session-photo-viewer').props.animationType).toBe(
      'fade',
    );

    dragDown();

    // On a phone the fade is off long before the photo has flown off. Here
    // the flight takes no time, so the two are checked apart.
    await waitFor(() =>
      expect(
        screen.getByTestId('session-photo-viewer').props.animationType,
      ).toBe('none'),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('keeps the fade on Android, which would build a new dialog for it', async () => {
    mockedGetPlatform.mockReturnValue(CONST.PLATFORM.ANDROID);
    const {onClose} = renderViewer();

    dragDown();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('session-photo-viewer').props.animationType).toBe(
      'fade',
    );
  });

  it('closes the viewer after a short, fast one, unless it was held at the end', async () => {
    const {onClose} = renderViewer();

    jest.mocked(getReleaseVelocity).mockReturnValueOnce(0);
    dragDown(60);
    await act(async () => {});
    expect(onClose).not.toHaveBeenCalled();

    dragDown(60);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
