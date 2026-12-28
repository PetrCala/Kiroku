/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The number block during a session replay (docs/session-replay.md, 4.4):
 * what the number, the drink counts and the bar draw from a play's clock, and
 * that the end of a play is the block at rest. The block at rest has its own
 * tests in SessionNumberBlock.test.tsx, which know nothing of a play.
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
import type * as Reanimated from 'react-native-reanimated';
import SessionNumberBlock from '@components/SessionNumberBlock';
import SessionReplayNumbers from '@components/SessionNumberBlock/SessionReplayNumbers';
import type {SessionNumbers} from '@libs/SessionNumbers';
import {getSessionReplayTimeline} from '@libs/SessionReplay';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {beers, night} from '../utils/sessionNights';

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
  return {clock, redraw};
}

const units = () =>
  screen.getByTestId('session-number-units').props.children as number;

function count(key: string) {
  const drink = screen.getByTestId(`session-number-drink-${key}`);
  const style = StyleSheet.flatten(drink.props.style as ViewStyle);
  return {
    shown: within(drink).getByText(/^[\d.]+$/).props.children as number,
    isSeen: style.opacity !== 0,
  };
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
    expect(drawRow).toHaveBeenLastCalledWith({units: 1, counts: [1, 0]});

    // Fifteen frames in which no block lands.
    for (let time = 26; time <= 250; time += 16) {
      // eslint-disable-next-line no-await-in-loop -- one frame after another
      await moveTo(clock, time);
    }
    expect(drawRow).toHaveBeenCalledTimes(drawn);

    await moveTo(clock, 251);
    expect(drawRow).toHaveBeenCalledTimes(drawn + 1);
    expect(drawRow).toHaveBeenLastCalledWith({units: 2.2, counts: [1, 1]});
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

  it('ends with the window over every block: where they end, on a bar they do not fill', () => {
    // Eight units of the twelve that fill a bar of 300 points.
    renderPlay(beers(8), 1040);

    expect(bar()).toEqual({
      window: -100,
      blocks: 100,
      opacity: 1,
      overflow: 'hidden',
    });
  });

  it('ends with the window in its place on a full bar', () => {
    renderPlay(beers(12), 1360);

    expect(Math.abs(bar().window)).toBe(0);
    expect(bar().blocks).toBe(0);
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
