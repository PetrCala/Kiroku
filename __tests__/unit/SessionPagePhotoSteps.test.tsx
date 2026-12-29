/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The photos of a timed night stepping in on the top of its page
 * (docs/session-replay.md, 9.2 and 9.3): what covers the pager during a play,
 * the count and the dots that follow, where the pager is sent and when, and
 * what the page rests on. The clock is moved by hand. Whether it looks right
 * and whether a finger is ever lost can only be seen on a phone.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import type {ScrollViewProps, ViewStyle} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import {getSessionReplayTimeline} from '@libs/SessionReplay';
import type {
  SessionReplayDrive,
  SessionReplayPhoto,
  SessionReplayTimeline,
} from '@libs/SessionReplay';
import {getNightReplayTimeline} from '@libs/SessionReplay/night';
import SessionPagePhotos from '@screens/DrinkingSession/SessionPageTop/SessionPagePhotos';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import {
  at,
  numbersOf,
  PUB_QUIZ,
  timedNightOf,
  timedSession,
} from '../utils/timedNights';

/** What the clock's watchers do when it moves, one for each mounted watcher. */
const mockWatchers = new Set<() => void>();

jest.mock('react-native-reanimated', () => {
  const {useEffect, useRef} = jest.requireActual<typeof React>('react');
  const reanimated = jest.requireActual<typeof Reanimated>(
    'react-native-reanimated/mock',
  );
  return {
    ...reanimated,
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
    // Reacts when the test says the clock has moved, and anew when what it
    // depends on becomes another, as the real one does.
    useAnimatedReaction: <TValue,>(
      prepare: () => TValue,
      react: (current: TValue, previous: TValue | null) => void,
      dependencies: unknown[],
    ) => {
      useEffect(() => {
        let previous: TValue | null = null;
        const watch = () => {
          const current = prepare();
          const before = previous;
          previous = current;
          react(current, before);
        };
        watch();
        mockWatchers.add(watch);
        return () => {
          mockWatchers.delete(watch);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, dependencies);
    },
  };
});

const mockTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const mockStyles = jest
  .requireActual<{default: (theme: ThemeColors) => ThemeStyles}>(
    '@styles/index',
  )
  .default(mockTheme);
const mockStyleUtils = jest
  .requireActual<{
    default: (theme: ThemeColors, styles: ThemeStyles) => unknown;
  }>('@styles/utils')
  .default(mockTheme, mockStyles);
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => mockStyles,
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => mockStyleUtils,
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => mockTheme,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('react-native-linear-gradient', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionNumberBlock', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ElementType;
  };
  return {
    __esModule: true,
    PressableWithFeedback: TouchableOpacity,
    PressableWithoutFeedback: TouchableOpacity,
  };
});

/** The images on the screen: which photo, and how to say it has loaded or won't. */
type MockImageProps = {
  source: {uri: string};
  onLoad?: () => void;
  onError?: () => void;
};
jest.mock('expo-image', () => {
  const {View} = require('react-native') as {View: React.ElementType};
  return {
    Image: ({source, onLoad, onError}: MockImageProps) => (
      <View testID={`image-${source.uri}`} onLoad={onLoad} onError={onError} />
    ),
  };
});

/** Where the pager was sent, in points, oldest first. */
const mockSentTo: number[] = [];
/** Whether the pager gets where it's sent. */
const mockPager = {isMoving: true};
jest.mock('@components/ScrollView', () => {
  const {forwardRef, useImperativeHandle} =
    jest.requireActual<typeof React>('react');
  const {View} = require('react-native') as {View: React.ElementType};
  return {
    __esModule: true,
    default: forwardRef(
      (props: ScrollViewProps, ref: React.Ref<{scrollTo: unknown}>) => {
        useImperativeHandle(ref, () => ({
          scrollTo: ({x}: {x: number}) => {
            mockSentTo.push(x);
            if (mockPager.isMoving) {
              props.onScroll?.({
                nativeEvent: {contentOffset: {x, y: 0}},
              } as Parameters<NonNullable<ScrollViewProps['onScroll']>>[0]);
            }
          },
        }));
        return (
          <View
            testID="pager"
            onScroll={props.onScroll}
            onScrollBeginDrag={props.onScrollBeginDrag}>
            {props.children}
          </View>
        );
      },
    ),
  };
});

const HIDDEN = {includeHiddenElements: true};
const WIDTH = 375;
const {PHOTO_FADE, PLAY_MAX, ZOOM} = CONST.SESSION_REPLAY;

const SESSION = timedSession(PUB_QUIZ);
const NUMBERS = numbersOf(SESSION);
const NIGHT = timedNightOf(SESSION);

function feedPhoto(id: string, clock: string): FeedPhoto {
  return {
    id,
    photo: {
      path: `path/${id}`,
      w: 800,
      h: 600,
      added_at: at(clock),
      added_by: 'me',
    },
    signed: {url: id, expires_at: 2e12},
  };
}

const ONE = feedPhoto('one', '20:15');
const TWO = feedPhoto('two', '21:40');
const THREE = feedPhoto('three', '23:45');
const PHOTOS = [ONE, TWO, THREE];

function timelineOf(photos: FeedPhoto[]): SessionReplayTimeline {
  const timeline = getNightReplayTimeline(
    NUMBERS,
    NIGHT,
    photos.map(({id, photo}) => ({id, ts: photo.added_at})),
  );
  if (!timeline) {
    throw new Error('This night should have a play.');
  }
  return timeline;
}

const TIMELINE = timelineOf(PHOTOS);
const momentOf = (id: string) =>
  TIMELINE.photos?.find(photo => photo.id === id)?.at ?? 0;

type Clock = Reanimated.SharedValue<number>;
function makeClock(start: number): Clock {
  const clock = {
    value: start,
    get: () => clock.value,
    set: (next: number) => {
      clock.value = next;
    },
  };
  return clock as unknown as Clock;
}

const onOpenPhoto = jest.fn();
const onLoadError = jest.fn();

function show(
  replay: SessionReplayDrive | undefined,
  photos = PHOTOS,
  nightPhotos?: SessionReplayPhoto[],
) {
  const element = (drive: typeof replay, list: FeedPhoto[]) => (
    <SessionPagePhotos
      testID="page"
      photos={list}
      numbers={NUMBERS}
      width={WIDTH}
      replay={drive}
      nightPhotos={nightPhotos}
      onOpenPhoto={onOpenPhoto}
      onLoadError={onLoadError}
    />
  );
  const view = render(element(replay, photos));
  return (drive = replay, list = photos) => view.rerender(element(drive, list));
}

/** Moves the clock, and lets everything that watches it catch up. */
async function moveTo(clock: Clock, time: number) {
  await act(async () => {
    clock.set(time);
    mockWatchers.forEach(watch => watch());
    await Promise.resolve();
  });
}

/** The pager's own image of a photo, and the one that lies over the pager. */
const imageIn = (part: 'pager' | 'page-photo-steps', id: string) =>
  within(screen.getByTestId(part, HIDDEN)).getByTestId(`image-${id}`, HIDDEN);

/** Every image of these photos on the screen loads: the pager's and the cover's. */
function load(...ids: string[]) {
  ids.forEach(id =>
    screen
      .queryAllByTestId(`image-${id}`, HIDDEN)
      .forEach(image => fireEvent(image, 'load')),
  );
}

const opacityOf = (testID: string) =>
  StyleSheet.flatten<ViewStyle>(
    screen.getByTestId(testID, HIDDEN).props.style as ViewStyle,
  ).opacity ?? 1;
const isCovered = () => opacityOf('page-photo-steps') === 1;
const countText = () => {
  const count = screen.getByTestId('page-photo-count');
  return JSON.stringify(
    count.findAll(node => typeof node.props.children === 'string').at(-1)?.props
      .children,
  );
};
const currentDot = () =>
  screen
    .getAllByTestId(/^session-photo-dot/, HIDDEN)
    .findIndex(dot => dot.props.testID === 'session-photo-dot-current');

/** A play that has begun, with the photos of these ids loaded. */
async function startPlay(...loaded: string[]) {
  const clock = makeClock(0);
  const update = show({time: clock, timeline: TIMELINE});
  load(...loaded);
  await moveTo(clock, 1);
  return {clock, update};
}

beforeEach(() => {
  mockWatchers.clear();
  mockSentTo.length = 0;
  mockPager.isMoving = true;
  onOpenPhoto.mockClear();
  onLoadError.mockClear();
});

describe('a play where photos step in', () => {
  it('waits on the first photo, with the pager where it is', async () => {
    const clock = makeClock(0);
    show({time: clock, timeline: TIMELINE});
    load('one', 'two', 'three');
    await moveTo(clock, 0);

    expect(isCovered()).toBe(true);
    expect(countText()).toBe('"1/3"');
    expect(mockSentTo).toEqual([]);
  });

  it('shows each photo as its moment comes, and the count and the dots follow', async () => {
    const {clock, update} = await startPlay('one', 'two', 'three');
    expect(countText()).toBe('"1/3"');

    await moveTo(clock, momentOf('two') + PHOTO_FADE / 2);
    update();
    expect(opacityOf('page-photo-step-two')).toBeCloseTo(0.5);
    expect(opacityOf('page-photo-step-three')).toBe(0);
    expect(countText()).toBe('"2/3"');
    expect(currentDot()).toBe(1);

    await moveTo(clock, momentOf('three') + PHOTO_FADE);
    update();
    expect(opacityOf('page-photo-step-three')).toBe(1);
    expect(countText()).toBe('"3/3"');
    expect(currentDot()).toBe(2);
  });

  it('sends the pager ahead under the cover, and moves nothing when it rests', async () => {
    const {clock} = await startPlay('one', 'two', 'three');
    expect(mockSentTo).toEqual([2 * WIDTH]);
    expect(isCovered()).toBe(true);
    // What is seen is still the first photo.
    expect(countText()).toBe('"1/3"');

    await moveTo(clock, momentOf('three') + 1);
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([2 * WIDTH]);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"3/3"');
  });

  it('replaces no view when it ends', async () => {
    const {clock} = await startPlay('one', 'two', 'three');
    const before = [
      'pager',
      'page-photo-0',
      'page-photo-steps',
      'page-photo-step-three',
    ].map(testID => screen.getByTestId(testID, HIDDEN));
    await moveTo(clock, PLAY_MAX);
    const after = [
      'pager',
      'page-photo-0',
      'page-photo-steps',
      'page-photo-step-three',
    ].map(testID => screen.getByTestId(testID, HIDDEN));
    after.forEach((view, index) => expect(view).toBe(before[index]));
  });

  it('leaves out a photo that has not loaded at its moment, and rests on the last that came in', async () => {
    const {clock, update} = await startPlay('one', 'two');
    expect(mockSentTo).toEqual([WIDTH]);
    await moveTo(clock, momentOf('two') + 1);
    await moveTo(clock, momentOf('three') + 1);
    // Too late for this play.
    load('three');
    await moveTo(clock, momentOf('three') + PHOTO_FADE);
    update();
    expect(opacityOf('page-photo-step-three')).toBe(0);

    await moveTo(clock, PLAY_MAX);
    expect(mockSentTo).toEqual([WIDTH]);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"2/3"');
  });

  it.each([
    ['over the pager', 'page-photo-steps'],
    ['in the pager', 'pager'],
  ] as const)('leaves out a photo that has only loaded %s', async (_, part) => {
    const {clock, update} = await startPlay('one', 'three');
    fireEvent(imageIn(part, 'two'), 'load');
    await moveTo(clock, momentOf('two') + 1);
    await moveTo(clock, momentOf('two') + PHOTO_FADE);
    update();

    expect(opacityOf('page-photo-step-two')).toBe(0);
    expect(countText()).toBe('"1/3"');
  });

  it('leaves out a photo whose image fails, and goes on with the rest', async () => {
    const {clock, update} = await startPlay('one', 'three');
    fireEvent(imageIn('pager', 'two'), 'error');
    expect(onLoadError).toHaveBeenCalledWith(TWO);

    await moveTo(clock, momentOf('two') + PHOTO_FADE);
    update();
    expect(opacityOf('page-photo-step-two')).toBe(0);
    expect(countText()).toBe('"1/3"');

    await moveTo(clock, momentOf('three') + PHOTO_FADE);
    await moveTo(clock, PLAY_MAX);
    update();
    expect(opacityOf('page-photo-step-three')).toBe(1);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"3/3"');
  });

  it('rests on the first photo when none of the others loads', async () => {
    const {clock} = await startPlay('one');
    await moveTo(clock, momentOf('two') + 1);
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([]);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"1/3"');
  });

  it('keeps the pager where it is while the first photo cannot cover it', async () => {
    const {clock} = await startPlay('two', 'three');
    expect(mockSentTo).toEqual([]);
    load('one');
    await moveTo(clock, 2);
    expect(mockSentTo).toEqual([2 * WIDTH]);
  });

  it('plays again from the first photo, and rests on the last again', async () => {
    const {clock} = await startPlay('one', 'two', 'three');
    await moveTo(clock, PLAY_MAX);
    // Somebody turns the pager back a photo.
    fireEvent(screen.getByTestId('pager'), 'scroll', {
      nativeEvent: {contentOffset: {x: WIDTH, y: 0}},
    });
    expect(countText()).toBe('"2/3"');

    await moveTo(clock, 0);
    expect(isCovered()).toBe(true);
    expect(countText()).toBe('"1/3"');
    await moveTo(clock, 1);
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([2 * WIDTH, 2 * WIDTH]);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"3/3"');
  });
});

describe('a touch that ends a play', () => {
  it('leaves the page on the last photo of the end state, where the pager already is', async () => {
    const {clock} = await startPlay('one', 'two', 'three');
    await moveTo(clock, momentOf('two') / 2);
    await moveTo(clock, PLAY_MAX);

    expect(countText()).toBe('"3/3"');
    expect(isCovered()).toBe(false);
    // Sent there before the touch, and not again.
    expect(mockSentTo).toEqual([2 * WIDTH]);
  });

  it('opens the photo that is shown then on a tap', async () => {
    mockPager.isMoving = false;
    const {clock} = await startPlay('one', 'two', 'three');
    await moveTo(clock, PLAY_MAX);
    // The pager hasn't got there, so the tap is on the first photo's page.
    fireEvent.press(screen.getByTestId('page-photo-0'));

    expect(onOpenPhoto).toHaveBeenCalledWith(2);
  });

  it('does not move the pager under the finger when it is not there yet', async () => {
    const clock = makeClock(0);
    show({time: clock, timeline: TIMELINE});
    fireEvent(screen.getByTestId('page-photo-0'), 'pressIn');
    load('one', 'two', 'three');
    await moveTo(clock, 1);
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([]);
    expect(isCovered()).toBe(true);
    expect(countText()).toBe('"3/3"');

    fireEvent(screen.getByTestId('page-photo-0'), 'pressOut');
    expect(mockSentTo).toEqual([2 * WIDTH]);
    expect(isCovered()).toBe(false);
  });

  it('gives the pager to a finger that turns it', async () => {
    mockPager.isMoving = false;
    const {clock} = await startPlay('one', 'two', 'three');
    await moveTo(clock, PLAY_MAX);
    expect(isCovered()).toBe(true);
    fireEvent(screen.getByTestId('pager'), 'scrollBeginDrag');

    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"1/3"');
  });

  it('leaves the page on the first photo when the play had not begun', async () => {
    const clock = makeClock(0);
    show({time: clock, timeline: TIMELINE});
    load('one', 'two', 'three');
    await moveTo(clock, 0);
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([]);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"1/3"');
  });
});

describe('photos that change during a play', () => {
  it('rests on the last photo that is left when one goes', async () => {
    const {clock, update} = await startPlay('one', 'two', 'three');
    await moveTo(clock, momentOf('two') + 1);

    // The play is over when its timeline is another: the clock goes to rest.
    const left = [ONE, TWO];
    update({time: clock, timeline: timelineOf(left)}, left);
    await moveTo(clock, PLAY_MAX);

    expect(countText()).toBe('"2/2"');
    expect(isCovered()).toBe(false);
  });

  it('is a page without steps when only the first photo is left', async () => {
    const {clock, update} = await startPlay('one', 'two', 'three');
    update({time: clock, timeline: timelineOf([ONE])}, [ONE]);
    await moveTo(clock, PLAY_MAX);

    expect(screen.queryByTestId('page-photo-steps', HIDDEN)).toBeNull();
    expect(screen.queryByTestId('page-photo-count')).toBeNull();
    expect(screen.getByTestId('page-photo-0')).toBeTruthy();
  });

  it('does not bring a photo in that arrives on a page at rest', async () => {
    const clock = makeClock(PLAY_MAX);
    const two = [ONE, TWO];
    const update = show({time: clock, timeline: timelineOf(two)}, two);
    update({time: clock, timeline: TIMELINE}, PHOTOS);
    load('one', 'two', 'three');
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([]);
    expect(isCovered()).toBe(false);
    expect(countText()).toBe('"1/3"');
  });
});

describe('the first play on a page that opened settled', () => {
  // The second photo is a minute into the night, so its moment is right at
  // the start of the play.
  const EARLY = [ONE, feedPhoto('two', '20:06'), THREE];
  const EARLY_TIMELINE = timelineOf(EARLY);

  it('has the photos up before it, unseen, with the pager on the first', () => {
    show(undefined, EARLY, EARLY_TIMELINE.photos);

    expect(isCovered()).toBe(false);
    expect(opacityOf('page-photo-step-two')).toBe(0);
    expect(countText()).toBe('"1/3"');
    expect(mockSentTo).toEqual([]);
  });

  it('brings in a photo from the start of the night, and replaces no view', async () => {
    const update = show(undefined, EARLY, EARLY_TIMELINE.photos);
    load('one', 'two', 'three');
    const parts = ['pager', 'page-photo-steps', 'page-photo-step-two'];
    const before = parts.map(id => screen.getByTestId(id, HIDDEN));

    // The tap: the page gets its drive, and the clock runs at once.
    const clock = makeClock(0);
    update({time: clock, timeline: EARLY_TIMELINE});
    await moveTo(clock, 0);
    expect(isCovered()).toBe(true);
    const moment = EARLY_TIMELINE.photos?.at(1)?.at ?? NaN;
    expect(moment).toBeLessThan(40);
    await moveTo(clock, moment + 16);
    await moveTo(clock, moment + PHOTO_FADE);
    update({time: clock, timeline: EARLY_TIMELINE});

    expect(opacityOf('page-photo-step-two')).toBe(1);
    expect(countText()).toBe('"2/3"');
    parts.forEach((id, index) =>
      expect(screen.getByTestId(id, HIDDEN)).toBe(before[index]),
    );
  });
});

describe('which images are loaded', () => {
  const imagesOf = (id: string) =>
    screen.queryAllByTestId(`image-${id}`, HIDDEN).length;

  it('is the first two on a page whose night cannot be played, as it always was', () => {
    show(undefined);
    expect(PHOTOS.map(({id}) => imagesOf(id))).toEqual([1, 1, 0]);
    expect(screen.queryByTestId('page-photo-steps', HIDDEN)).toBeNull();
  });

  it('is every photo that steps in on a page whose night plays, in the pager and over it', () => {
    show({time: makeClock(0), timeline: TIMELINE});
    expect(PHOTOS.map(({id}) => imagesOf(id))).toEqual([2, 2, 2]);
  });

  it('is the same on a page that opens settled and can play its night', () => {
    show(undefined, PHOTOS, TIMELINE.photos);
    expect(PHOTOS.map(({id}) => imagesOf(id))).toEqual([2, 2, 2]);
  });
});

describe('a play where no photo steps in', () => {
  const PLAIN = getSessionReplayTimeline(NUMBERS);
  if (!PLAIN) {
    throw new Error('This night should have a play.');
  }
  const scaleNow = () => {
    let view = imageIn('pager', 'one').parent;
    while (
      view &&
      !StyleSheet.flatten(view.props.style as ViewStyle)?.transform
    ) {
      view = view.parent;
    }
    const {transform} = StyleSheet.flatten(view?.props.style as ViewStyle);
    return (transform as Array<{scale: number}>)[0].scale;
  };

  it('lets the first photo settle in, with nothing over the pager', async () => {
    const clock = makeClock(0);
    const update = show({time: clock, timeline: PLAIN});
    expect(scaleNow()).toBeCloseTo(1 + ZOOM);
    expect(screen.queryByTestId('page-photo-steps', HIDDEN)).toBeNull();

    await moveTo(clock, PLAY_MAX);
    update();
    expect(scaleNow()).toBe(1);
  });

  it('leaves the pager to whoever turns it once the play has started', async () => {
    const clock = makeClock(0);
    show({time: clock, timeline: PLAIN});
    mockSentTo.length = 0;
    await moveTo(clock, 1);
    fireEvent(screen.getByTestId('pager'), 'scroll', {
      nativeEvent: {contentOffset: {x: WIDTH, y: 0}},
    });
    await moveTo(clock, PLAY_MAX);

    expect(mockSentTo).toEqual([]);
    expect(countText()).toBe('"2/3"');
  });

  it('does not zoom without a play', () => {
    show(undefined);
    expect(scaleNow()).toBe(1);
  });

  it('does not zoom when a photo steps in', () => {
    show({time: makeClock(0), timeline: TIMELINE});
    expect(scaleNow()).toBe(1);
  });
});
