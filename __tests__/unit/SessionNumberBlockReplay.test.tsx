/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The number block with the session replay's drive (docs/session-replay.md,
 * 4.4): what the number, the drink counts and the bar draw from the clock,
 * that the row keeps one layout while they step, and that with the clock at
 * the end the same views draw the block at rest. The block without a drive
 * has its own tests in SessionNumberBlock.test.tsx, which know nothing of a
 * play.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import type {ReactTestInstance} from 'react-test-renderer';
import type * as Reanimated from 'react-native-reanimated';
import SessionNumberBlock from '@components/SessionNumberBlock';
import SessionReplayClock from '@components/SessionNumberBlock/SessionReplayClock';
import SessionReplayNumbers from '@components/SessionNumberBlock/SessionReplayNumbers';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import formatKnownDuration from '@libs/formatKnownDuration';
import type {SessionNumbers} from '@libs/SessionNumbers';
import {
  getSessionReplayClockStep,
  getSessionReplayFrame,
  getSessionReplayTimeline,
} from '@libs/SessionReplay';
import type {
  SessionReplayDrive,
  SessionReplayFrame,
  SessionReplayTimeline,
} from '@libs/SessionReplay';
import formatNightTime from '@libs/SessionReplay/clockText';
import {getNightReplayTimeline} from '@libs/SessionReplay/night';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import {beers, night} from '../utils/sessionNights';
import type {NightDrink} from '../utils/sessionNights';
import {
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
    // The library's mock hands out a new shared value on every render.
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
    // The library's mock never reacts. This one does when the test says the
    // clock has moved.
    useAnimatedReaction: <TValue,>(
      prepare: () => TValue,
      react: (current: TValue, previous: TValue | null) => void,
    ) => {
      const latest = useRef({prepare, react});
      latest.current = {prepare, react};
      useEffect(() => {
        let previous: TValue | null = null;
        const watch = () => {
          const current = latest.current.prepare();
          const before = previous;
          previous = current;
          latest.current.react(current, before);
        };
        watch();
        mockWatchers.add(watch);
        return () => {
          mockWatchers.delete(watch);
        };
      }, []);
    },
  };
});

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));

const createStyles = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index').default;
const createStyleUtils = jest.requireActual<{
  default: (theme: ThemeColors, styles: ThemeStyles) => unknown;
}>('@styles/utils').default;
const lightTheme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;

const WIDTH = 300;
const HIDDEN = {includeHiddenElements: true};
/** Where the clock of a block at rest stands: past the end of any play. */
const REST = CONST.SESSION_REPLAY.PLAY_MAX;

type Clock = Reanimated.SharedValue<number>;

/** A play's clock that the test moves by hand. */
function makeClock(start = 0): Clock {
  const clock = {
    value: start,
    get: () => clock.value,
    set: (next: number) => {
      clock.value = next;
    },
  };
  return clock as unknown as Clock;
}

function driveOf(numbers: SessionNumbers, time: Clock): SessionReplayDrive {
  const timeline = getSessionReplayTimeline(numbers);
  if (!timeline) {
    throw new Error('This night should have a play.');
  }
  return {time, timeline};
}

/** Moves the clock and lets everything that watches it catch up. */
async function moveTo(clock: Clock, time: number) {
  await act(async () => {
    clock.set(time);
    mockWatchers.forEach(watch => watch());
    await Promise.resolve();
  });
}

/**
 * The block of a night as a play draws it with the clock at `time`, on a bar
 * of `WIDTH` points.
 */
function renderPlay(numbers: SessionNumbers, time = 0, width = WIDTH) {
  const clock = makeClock(time);
  const drive = driveOf(numbers, clock);
  const view = render(<SessionNumberBlock numbers={numbers} replay={drive} />);
  if (screen.queryByTestId('session-number-scale-reveal', HIDDEN)) {
    fireEvent(
      screen.getByTestId('session-number-scale-reveal', HIDDEN),
      'layout',
      {nativeEvent: {layout: {width, height: 6, x: 0, y: 0}}},
    );
  }
  // Drawn again, as a frame of the clock would.
  const redraw = () =>
    view.rerender(<SessionNumberBlock numbers={numbers} replay={{...drive}} />);
  redraw();
  return {clock, redraw, unmount: view.unmount};
}

const shownIn = (testID: string) =>
  screen.getByTestId(testID, HIDDEN).props.children as number;

const units = () => shownIn('session-number-units');

function count(key: string) {
  const drink = screen.getByTestId(`session-number-drink-${key}`);
  const style = StyleSheet.flatten(drink.props.style as ViewStyle);
  return {
    shown: shownIn(`session-number-drink-${key}-count`),
    isSeen: style.opacity !== 0,
  };
}

/** The values whose place the row keeps free: the number's, then each count's. */
const held = (keys: string[]) => [
  shownIn('session-number-units-hold'),
  ...keys.map(key => shownIn(`session-number-drink-${key}-hold`)),
];

/** The view a view lies in. */
function hostParentOf(node: ReactTestInstance) {
  let parent = node.parent;
  while (parent && typeof parent.type !== 'string') {
    parent = parent.parent;
  }
  return parent;
}

/** The kind of every view under one, top down: what React would have to swap. */
function shapeOf(node: ReactTestInstance | string): unknown {
  if (typeof node === 'string') {
    return 'text';
  }
  return [String(node.type), node.children.map(shapeOf)];
}

type Shift = {translateX: number};

function translateOf(style: ViewStyle): number {
  const transform = (style.transform ?? []) as Shift[];
  return transform.at(0)?.translateX ?? 0;
}

/** Where the bar's window and the blocks inside it are, and whether it shows. */
function bar() {
  const frame = screen.getByTestId('session-number-scale-window', HIDDEN);
  const frameStyle = StyleSheet.flatten(frame.props.style as ViewStyle);
  const blocks = screen.getByTestId('session-number-block-0', HIDDEN).parent
    ?.parent;
  const blocksStyle = StyleSheet.flatten(
    (blocks?.props as {style: ViewStyle}).style,
  );
  return {
    window: translateOf(frameStyle),
    blocks: translateOf(blocksStyle),
    opacity: frameStyle.opacity,
    overflow: frameStyle.overflow,
  };
}

beforeEach(() => {
  mockWatchers.clear();
  const styles = createStyles(lightTheme);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useTheme')
    .default.mockReturnValue(lightTheme);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(styles);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useStyleUtils')
    .default.mockReturnValue(createStyleUtils(lightTheme, styles));
});

describe('the number and the counts during a play', () => {
  // Three blocks in 640 ms: they land at 0, 250 and 500.
  const NIGHT = night([['beer'], ['wine'], ['beer']]);

  it('start empty, each drink type in its place and not seen', () => {
    renderPlay(NIGHT);

    expect(units()).toBe(0);
    expect(count('beer')).toEqual({shown: 0, isSeen: false});
    expect(count('wine')).toEqual({shown: 0, isSeen: false});
  });

  it('keep the words beside the number as they are at rest', () => {
    renderPlay(NIGHT);

    expect(
      screen.getByText(
        `sessionNumbers.units:${JSON.stringify({unitCount: NIGHT.units})}`,
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('session-number-duration')).toBeTruthy();
  });

  it('step with the blocks as they start to land', async () => {
    const {clock} = renderPlay(NIGHT);

    await moveTo(clock, 1);
    expect(units()).toBe(1);
    expect(count('beer')).toEqual({shown: 1, isSeen: true});
    expect(count('wine')).toEqual({shown: 0, isSeen: false});

    // Between two blocks nothing changes.
    await moveTo(clock, 240);
    expect(units()).toBe(1);

    await moveTo(clock, 251);
    expect(units()).toBe(2.2);
    expect(count('wine')).toEqual({shown: 1, isSeen: true});

    await moveTo(clock, 501);
    expect(units()).toBe(3.2);
    expect(count('beer')).toEqual({shown: 2, isSeen: true});
  });

  it('end on the session own number and counts', async () => {
    const {clock} = renderPlay(NIGHT);

    await moveTo(clock, 640);

    expect(units()).toBe(NIGHT.units);
    NIGHT.drinkCounts.forEach(({key, count: settled}) => {
      expect(count(key)).toEqual({shown: settled, isSeen: true});
    });
  });

  it('go back to empty when the clock does, for the next play', async () => {
    const {clock} = renderPlay(NIGHT);
    await moveTo(clock, 640);

    await moveTo(clock, 0);

    expect(units()).toBe(0);
    expect(count('beer')).toEqual({shown: 0, isSeen: false});
  });

  it('draw the row again only when a block lands', async () => {
    const clock = makeClock();
    const drawRow = jest.fn(() => null);
    render(
      <SessionReplayNumbers replay={driveOf(NIGHT, clock)}>
        {drawRow}
      </SessionReplayNumbers>,
    );
    await moveTo(clock, 10);
    const drawn = drawRow.mock.calls.length;
    expect(drawRow).toHaveBeenLastCalledWith({
      landed: 1,
      units: 1,
      counts: [1, 0],
    });

    // Fifteen frames in which no block lands.
    for (let time = 26; time <= 250; time += 16) {
      // eslint-disable-next-line no-await-in-loop -- one frame after another
      await moveTo(clock, time);
    }
    expect(drawRow).toHaveBeenCalledTimes(drawn);

    await moveTo(clock, 251);
    expect(drawRow).toHaveBeenCalledTimes(drawn + 1);
    expect(drawRow).toHaveBeenLastCalledWith({
      landed: 2,
      units: 2.2,
      counts: [1, 1],
    });
  });

  it('show what the one frame function says, at every moment of a play', async () => {
    const drive = driveOf(NIGHT, makeClock());
    const drawRow = jest.fn<null, [SessionReplayFrame]>(() => null);
    render(
      <SessionReplayNumbers replay={drive}>{drawRow}</SessionReplayNumbers>,
    );

    for (const time of [0, 1, 250, 251, 500, 501, 640, REST]) {
      // eslint-disable-next-line no-await-in-loop -- one moment after another
      await moveTo(drive.time, time);
      expect(drawRow.mock.calls.at(-1)?.at(0)).toEqual(
        getSessionReplayFrame(time, drive.timeline),
      );
    }
  });
});

describe('the row layout during a play', () => {
  // Five wines of 1.2 units: 1.2, 2.4, 3.6 and 4.8 on the way to 6.
  const WINES = night(Array.from({length: 5}, (): NightDrink => ['wine']));
  // A beer of 3.5 among others: 3.5 units land on the way to 6.2.
  const MIXED = night([['beer', 3.5], ['wine'], ['beer'], ['small_beer']]);

  const settled = (numbers: SessionNumbers) => [
    numbers.units,
    ...numbers.drinkCounts.map(({count: settledCount}) => settledCount),
  ];
  const keys = (numbers: SessionNumbers) =>
    numbers.drinkCounts.map(({key}) => key);
  const styleOf = (testID: string) =>
    StyleSheet.flatten(
      screen.getByTestId(testID, HIDDEN).props.style as ViewStyle,
    );

  it('keeps the place of the settled number, words and counts in every frame', async () => {
    const {clock} = renderPlay(MIXED);
    const {timeline} = driveOf(MIXED, clock);

    expect(units()).toBe(0);
    expect(held(keys(MIXED))).toEqual(settled(MIXED));

    for (const step of timeline.steps) {
      // eslint-disable-next-line no-await-in-loop -- one block after another
      await moveTo(clock, step.at + 1);
      expect(held(keys(MIXED))).toEqual(settled(MIXED));
    }
    await moveTo(clock, REST);
    expect(held(keys(MIXED))).toEqual(settled(MIXED));
  });

  it('shows the units that have landed, as they are', async () => {
    const {clock} = renderPlay(WINES);
    const {timeline} = driveOf(WINES, clock);
    const shown: number[] = [];

    for (const step of timeline.steps) {
      // eslint-disable-next-line no-await-in-loop -- one block after another
      await moveTo(clock, step.at + 1);
      shown.push(units());
    }

    // On the way wider than the 6 they settle on, and still themselves.
    expect(shown).toEqual([1.2, 2.4, 3.6, 4.8, 6]);
  });

  it('lets the words follow the number: they lie with it over the kept place', () => {
    renderPlay(MIXED);

    const hold = screen.getByTestId('session-number-lead-hold', HIDDEN);
    const seen = screen.getByTestId('session-number-lead');
    const wording = `sessionNumbers.units:${JSON.stringify({
      unitCount: MIXED.units,
    })}`;

    // The kept place is the settled number and the words, unseen and unread.
    expect(styleOf('session-number-lead-hold').opacity).toBe(0);
    expect(hold.props.accessibilityElementsHidden).toBe(true);
    expect(hold.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(hold.props['aria-hidden']).toBe(true);
    expect(within(hold).getByText(wording, HIDDEN)).toBeTruthy();
    expect(within(hold).getByText(String(MIXED.units), HIDDEN)).toBeTruthy();

    // What is seen lies over it from its left edge, a row of its own: the
    // number, and after it the room the words stand in.
    expect(styleOf('session-number-lead')).toEqual(
      expect.objectContaining({
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        flexDirection: 'row',
        alignItems: 'center',
      }),
    );
    expect(within(seen).getByText(wording)).toBeTruthy();
    expect(within(seen).getByTestId('session-number-units')).toBeTruthy();
    expect(within(seen).getByTestId('session-number-duration')).toBeTruthy();
    expect(
      within(screen.getByTestId('session-number-words')).getByText(wording),
    ).toBeTruthy();
  });

  it('gives the counts the room they have at rest, whatever the number is', () => {
    renderPlay(MIXED);

    // What takes room beside the counts is the settled copy alone: what is
    // seen lies over it and takes none, in the same box.
    const hold = screen.getByTestId('session-number-lead-hold', HIDDEN);
    const seen = screen.getByTestId('session-number-lead');

    expect(hostParentOf(seen)).toBe(hostParentOf(hold));
    expect(styleOf('session-number-lead').position).toBe('absolute');
    expect(styleOf('session-number-lead-hold').position).toBeUndefined();
  });

  describe('the words when a wider number leaves them no room', () => {
    /** The row is laid out: the number with its words, and the counts. */
    const layOut = ({
      lead,
      counts,
      countWidths,
    }: {
      lead: {x: number; width: number};
      counts: {x: number; width: number};
      countWidths: Record<string, number>;
    }) => {
      const box = hostParentOf(
        screen.getByTestId('session-number-lead-hold', HIDDEN),
      );
      const firstCount = screen.getByTestId(
        `session-number-drink-${Object.keys(countWidths).at(0)}`,
        HIDDEN,
      );
      const layoutOf = (layout: {x?: number; width: number}) => ({
        nativeEvent: {layout: {x: 0, y: 0, height: 48, ...layout}},
      });

      act(() => {
        fireEvent(box ?? screen.root, 'layout', layoutOf(lead));
        fireEvent(
          hostParentOf(firstCount) ?? screen.root,
          'layout',
          layoutOf(counts),
        );
        Object.entries(countWidths).forEach(([key, width]) =>
          fireEvent(
            screen.getByTestId(`session-number-drink-${key}`, HIDDEN),
            'layout',
            // Where a count lies isn't read: a browser doesn't say when it
            // moves.
            layoutOf({x: 999, width}),
          ),
        );
      });
    };

    it('go out of sight under a line as high as the row, and never over a count', () => {
      renderPlay(MIXED);

      // The words are the second thing in a wrapping line whose first is as
      // high as the row: when they don't fit after the number they go under
      // it, where nothing is shown.
      const words = screen.getByTestId('session-number-words');
      const [line, wording] = words.children as ReactTestInstance[];

      expect(styleOf('session-number-words')).toEqual(
        expect.objectContaining({
          flex: 1,
          minWidth: 0,
          alignSelf: 'stretch',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          overflow: 'hidden',
        }),
      );
      expect(words.children).toHaveLength(2);
      expect(StyleSheet.flatten(line.props.style as ViewStyle).height).toBe(
        '100%',
      );
      expect(
        within(wording).getByTestId('session-number-duration'),
      ).toBeTruthy();
    });

    it('have no more than their own place until the row is laid out', () => {
      renderPlay(MIXED);

      // A pixel past it, so that the settled words always fit.
      expect(styleOf('session-number-lead').right).toBe(-1);
    });

    it('may reach as far as the first count, on a row whose counts leave room', () => {
      renderPlay(MIXED);

      // The number and words end at 16 + 100. The counts' room begins at 128
      // and is 200 wide. The counts take 30 + 12 + 40 + 12 + 30 of it, at its
      // right end.
      layOut({
        lead: {x: 16, width: 100},
        counts: {x: 128, width: 200},
        countWidths: {beer: 30, wine: 40, small_beer: 30},
      });

      // The first count begins at 128 + 76: 88 past the words.
      expect(styleOf('session-number-lead').right).toBe(-(88 + 1));
    });

    it('have the gap before the counts and no more when the counts fill their room', () => {
      renderPlay(MIXED);

      // Counts wider than their room are on two lines: they are taken to
      // begin where their room begins.
      layOut({
        lead: {x: 16, width: 100},
        counts: {x: 128, width: 100},
        countWidths: {beer: 30, wine: 40, small_beer: 30},
      });

      expect(styleOf('session-number-lead').right).toBe(-(12 + 1));
    });

    it('follow the row when it gets narrower, though no count changes its size', () => {
      renderPlay(MIXED);
      const widths = {beer: 30, wine: 40, small_beer: 30};

      layOut({
        lead: {x: 16, width: 100},
        counts: {x: 128, width: 400},
        countWidths: widths,
      });
      expect(styleOf('session-number-lead').right).toBe(-(288 + 1));

      // A narrower window: only the counts' room hears of it.
      const counts = hostParentOf(
        screen.getByTestId('session-number-drink-beer', HIDDEN),
      );
      act(() => {
        fireEvent(counts ?? screen.root, 'layout', {
          nativeEvent: {layout: {x: 128, y: 0, width: 130, height: 48}},
        });
      });

      expect(styleOf('session-number-lead').right).toBe(-(18 + 1));
    });

    it('wait for every count before they take any room', () => {
      renderPlay(MIXED);

      layOut({
        lead: {x: 16, width: 100},
        counts: {x: 128, width: 400},
        countWidths: {beer: 30, wine: 40},
      });

      expect(styleOf('session-number-lead').right).toBe(-1);
    });

    it('measures nothing in a block without a drive', () => {
      render(<SessionNumberBlock numbers={MIXED} />);

      const row = hostParentOf(screen.getByTestId('session-number-units'));
      const counts = hostParentOf(
        screen.getByTestId('session-number-drink-beer'),
      );

      expect(row?.props.onLayout).toBeUndefined();
      expect(counts?.props.onLayout).toBeUndefined();
      expect(
        screen.getByTestId('session-number-drink-beer').props.onLayout,
      ).toBeUndefined();
    });
  });

  it('lays a count on the way over the settled one, which keeps its place', async () => {
    // Half a beer and half a beer: the count reads 0.5 on the way to 1.
    const numbers = night([['beer', 0.5], ['beer', 0.5], ['wine']]);
    const {clock} = renderPlay(numbers);

    await moveTo(clock, 1);

    expect(count('beer')).toEqual({shown: 0.5, isSeen: true});
    expect(held(['beer', 'wine'])).toEqual([numbers.units, 1, 1]);

    const hold = screen.getByTestId('session-number-drink-beer-hold', HIDDEN);
    expect(styleOf('session-number-drink-beer-hold').opacity).toBe(0);
    expect(hold.props['aria-hidden']).toBe(true);
    expect(hold.props.importantForAccessibility).toBe('no');
    expect(styleOf('session-number-drink-beer-count')).toEqual(
      expect.objectContaining({position: 'absolute', left: 0, top: 0}),
    );
    // In a row, or the count would be cut to the width of its place.
    expect(
      StyleSheet.flatten(
        (hostParentOf(hold)?.props as {style: ViewStyle}).style,
      ).flexDirection,
    ).toBe('row');
  });

  it('keeps a drink type that comes late in its place, as wide as it ends', async () => {
    const numbers = night([['beer'], ['beer'], ['wine', 12]]);
    const {clock} = renderPlay(numbers);

    await moveTo(clock, 1);

    expect(count('wine')).toEqual({shown: 0, isSeen: false});
    expect(held(['beer', 'wine'])).toEqual([16.4, 2, 12]);
  });

  it('is drawn by the same views from the empty frame to the block at rest', async () => {
    const {clock} = renderPlay(MIXED);
    const row = () =>
      shapeOf(
        hostParentOf(
          hostParentOf(screen.getByTestId('session-number-lead')) ??
            screen.root,
        ) ?? 'text',
      );
    const empty = row();

    for (const time of [1, 300, 600, 720, REST]) {
      // eslint-disable-next-line no-await-in-loop -- one moment after another
      await moveTo(clock, time);
      expect(row()).toEqual(empty);
    }
  });
});

describe('the bar during a play', () => {
  it('shows nothing at the start: the window is off to the left, the blocks stay put', () => {
    renderPlay(beers(3));

    expect(bar()).toEqual({
      window: -WIDTH,
      blocks: WIDTH,
      opacity: 1,
      overflow: 'hidden',
    });
  });

  it('shows nothing until it knows how wide it is', () => {
    renderPlay(beers(3), 320, 0);

    expect(bar().opacity).toBe(0);
  });

  it('shows all of itself at rest without waiting to know how wide it is', () => {
    renderPlay(beers(3), REST, 0);

    expect(bar().opacity).toBe(1);
    expect(Math.abs(bar().window)).toBe(0);
  });

  it('uncovers the blocks from the left as they land', () => {
    // Each beer is a twelfth of the bar. 320 ms in, the first has landed, the
    // second is 87.5 % there and the third waits, so 1.875 twelfths show.
    renderPlay(beers(3), 320);

    const expected = Math.round(WIDTH * (1 - 1.875 / 12));
    expect(bar().window).toBe(-expected);
    expect(bar().blocks).toBe(expected);
  });

  it('moves by whole points, so the blocks stay on their pixels', () => {
    renderPlay(beers(3), 77, 333);

    expect(Number.isInteger(bar().window)).toBe(true);
    expect(bar().window + bar().blocks).toBe(0);
  });

  it('has uncovered every block as the play ends, on a bar they do not fill', () => {
    // Eight units of the twelve that fill a bar of 300 points.
    renderPlay(beers(8), 1039.99);

    expect(bar()).toEqual({
      window: -100,
      blocks: 100,
      opacity: 1,
      overflow: 'hidden',
    });
  });

  it('lies in its place, moved by nothing, from the end of the play on', () => {
    [1040, REST].forEach(time => {
      const view = renderPlay(beers(8), time);

      expect(Math.abs(bar().window)).toBe(0);
      expect(Math.abs(bar().blocks)).toBe(0);
      expect(bar().opacity).toBe(1);
      view.unmount();
    });
  });

  it('ends with the window in its place on a full bar', () => {
    renderPlay(beers(12), 1360);

    expect(Math.abs(bar().window)).toBe(0);
    expect(Math.abs(bar().blocks)).toBe(0);
  });

  it('draws the same blocks as at rest, inside the window', () => {
    const numbers = beers(3);
    const atRest = render(<SessionNumberBlock numbers={numbers} />);
    const resting = [0, 1, 2].map(
      index =>
        screen.getByTestId(`session-number-block-${index}`, HIDDEN).props
          .style as ViewStyle,
    );
    expect(
      screen.queryByTestId('session-number-scale-reveal', HIDDEN),
    ).toBeNull();
    atRest.unmount();

    renderPlay(numbers, 100);

    expect(
      [0, 1, 2].map(
        index =>
          screen.getByTestId(`session-number-block-${index}`, HIDDEN).props
            .style as ViewStyle,
      ),
    ).toEqual(resting);
  });
});

describe('a block that keeps its drive at rest', () => {
  const NIGHT = night([['beer', 3.5], ['wine'], ['beer'], ['small_beer']]);

  /** What a user sees of the block: the number, each count, the blocks. */
  function seen(numbers: SessionNumbers) {
    return {
      units: units(),
      counts: numbers.drinkCounts.map(({key}) => {
        const drink = screen.getByTestId(`session-number-drink-${key}`);
        const shown = screen.queryByTestId(`session-number-drink-${key}-count`);
        return {
          count: shown
            ? (shown.props.children as number)
            : numbers.drinkCounts.find(drinkCount => drinkCount.key === key)
                ?.count,
          opacity: StyleSheet.flatten(drink.props.style as ViewStyle).opacity,
        };
      }),
      blocks: numbers.drinkBlocks.map(
        (_, index) =>
          screen.getByTestId(`session-number-block-${index}`, HIDDEN).props
            .style as ViewStyle,
      ),
    };
  }

  it('draws what the block without a drive draws', () => {
    const plain = render(<SessionNumberBlock numbers={NIGHT} />);
    const withoutDrive = seen(NIGHT);
    plain.unmount();

    renderPlay(NIGHT, REST);

    expect(seen(NIGHT)).toEqual(withoutDrive);
    // The kept places are those of what is shown, so the row is laid out as
    // the block without a drive lays it out.
    expect(held(NIGHT.drinkCounts.map(({key}) => key))).toEqual([
      NIGHT.units,
      ...NIGHT.drinkCounts.map(({count: settled}) => settled),
    ]);
    expect(Math.abs(bar().window)).toBe(0);
    expect(Math.abs(bar().blocks)).toBe(0);
  });

  it('draws another night whole when one comes in under it', () => {
    const clock = makeClock(REST);
    const view = render(
      <SessionNumberBlock numbers={NIGHT} replay={driveOf(NIGHT, clock)} />,
    );
    // Sixteen beers play for longer than the night before them did.
    const longer = beers(16);

    view.rerender(
      <SessionNumberBlock numbers={longer} replay={driveOf(longer, clock)} />,
    );

    expect(units()).toBe(16);
    expect(count('beer')).toEqual({shown: 16, isSeen: true});
    expect(Math.abs(bar().window)).toBe(0);
  });
});

describe('a block that is handed another night while it waits', () => {
  it('stays empty, with the new night in place', () => {
    const clock = makeClock(0);
    const numbers = beers(3);
    const view = render(
      <SessionNumberBlock numbers={numbers} replay={driveOf(numbers, clock)} />,
    );
    const more = night([['beer'], ['beer'], ['beer'], ['wine']]);

    view.rerender(
      <SessionNumberBlock numbers={more} replay={driveOf(more, clock)} />,
    );

    expect(units()).toBe(0);
    expect(count('beer')).toEqual({shown: 0, isSeen: false});
    expect(count('wine')).toEqual({shown: 0, isSeen: false});
  });

  it('comes up full when it comes up at rest', () => {
    // Mounted anew with the clock at the end, as when the page moves the
    // block from under a photo: no empty frame first.
    const numbers = beers(3);
    const drawRow = jest.fn<null, [SessionReplayFrame]>(() => null);

    render(
      <SessionReplayNumbers replay={driveOf(numbers, makeClock(REST))}>
        {drawRow}
      </SessionReplayNumbers>,
    );

    expect(drawRow.mock.calls.at(0)?.at(0)).toEqual({
      landed: 3,
      units: 3,
      counts: [3],
    });
  });
});

describe('a night with nothing to play', () => {
  it('draws a blackout as its one line, whatever drives it', () => {
    const numbers = night([['beer'], ['beer'], ['beer']], {blackout: true});
    const drive = driveOf(beers(3), makeClock(0));

    render(<SessionNumberBlock numbers={numbers} replay={drive} />);

    expect(screen.getByTestId('session-number-blackout', HIDDEN)).toBeTruthy();
    expect(
      screen.queryByTestId('session-number-scale-reveal', HIDDEN),
    ).toBeNull();
  });
});

describe("a timed night's clock", () => {
  // The pub quiz, logged live from 20:05 to 01:10.
  const SESSION = timedSession(PUB_QUIZ);
  const NUMBERS = numbersOf(SESSION);

  function timedTimeline(): SessionReplayTimeline {
    const timeline = getNightReplayTimeline(NUMBERS, timedNightOf(SESSION));
    if (!timeline?.night) {
      throw new Error('This night should play in its own rhythm.');
    }
    return timeline;
  }
  const TIMELINE = timedTimeline();

  /** The block of the pub quiz as a play draws it with the clock at `time`. */
  function renderTimed(time = 0) {
    const clock = makeClock(time);
    const drive = {time: clock, timeline: TIMELINE};
    const view = render(
      <SessionNumberBlock numbers={NUMBERS} replay={drive} />,
    );
    view.rerender(<SessionNumberBlock numbers={NUMBERS} replay={{...drive}} />);
    return clock;
  }

  const clockText = () =>
    screen.queryByTestId('session-number-clock', HIDDEN)?.props.children as
      string | undefined;
  const durationText = formatKnownDuration(
    NUMBERS,
    ((key: string) => key) as LocaleContextProps['translate'],
  );

  it('stands where the duration sits as the night begins, at its first drink', () => {
    renderTimed(0);

    expect(clockText()).toBe('20:05');
    expect(screen.queryByTestId('session-number-duration', HIDDEN)).toBeNull();
  });

  it("tells each group's time as its block starts to land", async () => {
    const clock = renderTimed(0);
    const groups = TIMELINE.night?.groups ?? [];

    expect(groups).toHaveLength(7);
    for (const [group, time] of [
      [1, '20:50'],
      [3, '22:25'],
      [4, '23:40'],
      [6, '01:05'],
    ] as const) {
      // eslint-disable-next-line no-await-in-loop -- one moment after another
      await moveTo(clock, groups[group].at);

      expect(clockText()).toBe(time);
    }
  });

  it("shows the clock's step, at every moment of a play", async () => {
    const clock = renderTimed(0);

    for (let time = 0; time <= TIMELINE.duration + 40; time += 20) {
      // eslint-disable-next-line no-await-in-loop -- one moment after another
      await moveTo(clock, time);
      const step = getSessionReplayClockStep(time, TIMELINE);
      const expected =
        step === undefined ? undefined : formatNightTime(step, 'UTC');

      expect(clockText()).toBe(expected);
      expect(
        screen.queryByTestId('session-number-duration', HIDDEN) === null,
      ).toBe(expected !== undefined);
    }
  });

  it('gives way to the duration at rest', async () => {
    const clock = renderTimed(0);
    await moveTo(clock, REST);

    expect(clockText()).toBeUndefined();
    expect(
      screen.getByTestId('session-number-duration', HIDDEN).props.children,
    ).toBe(durationText);
  });

  it('stands in the words that give way to the counts on a crowded row', () => {
    renderTimed(0);
    const words = screen.getByTestId('session-number-words');

    // In the same wrapping line as the units, so it goes out of sight with
    // them when the room before the first count runs out.
    expect(within(words).getByTestId('session-number-clock')).toBeTruthy();
    expect(
      within(words).getByText(
        `sessionNumbers.units:${JSON.stringify({unitCount: NUMBERS.units})}`,
        HIDDEN,
      ),
    ).toBeTruthy();
    expect(StyleSheet.flatten(words.props.style as ViewStyle)).toEqual(
      expect.objectContaining({flexWrap: 'wrap', overflow: 'hidden'}),
    );
  });

  it('leaves the kept place to the duration, so the row is laid out as at rest', () => {
    renderTimed(0);
    const hold = screen.getByTestId('session-number-lead-hold', HIDDEN);

    expect(durationText).toBeDefined();
    expect(
      within(hold).getByText(durationText ?? '', HIDDEN).props.children,
    ).toBe(durationText);
    expect(within(hold).queryByText('20:05', HIDDEN)).toBeNull();
  });

  it('moves on by itself: the row is still drawn again only when a block lands', async () => {
    const clock = makeClock(0);
    const drive = {time: clock, timeline: TIMELINE};
    const drawRow = jest.fn(() => null);
    const drawClock = jest.fn((shown: string | undefined) =>
      shown ? null : null,
    );
    render(
      <>
        <SessionReplayNumbers replay={drive}>{drawRow}</SessionReplayNumbers>
        <SessionReplayClock replay={drive}>{drawClock}</SessionReplayClock>
      </>,
    );
    // Between the first block's landing and the second's, 20:05 to 20:50.
    const from = TIMELINE.steps[0].at + 1;
    const to = TIMELINE.steps[1].at;
    await moveTo(clock, from);
    const rows = drawRow.mock.calls.length;
    const clocks = drawClock.mock.calls.length;

    const seen = new Set<string | undefined>();
    for (let time = from; time < to; time += 4) {
      // eslint-disable-next-line no-await-in-loop -- one frame after another
      await moveTo(clock, time);
      seen.add(drawClock.mock.calls.at(-1)?.[0]);
    }

    expect(drawRow).toHaveBeenCalledTimes(rows);
    // The clock went through its steps, each drawn once.
    expect(seen.size).toBeGreaterThan(3);
    expect(drawClock.mock.calls.length - clocks).toBe(seen.size - 1);
  });

  it('is not there on a plain night', () => {
    renderPlay(night([['beer'], ['wine'], ['beer']]));

    expect(clockText()).toBeUndefined();
    expect(screen.getByTestId('session-number-duration', HIDDEN)).toBeTruthy();
  });
});
