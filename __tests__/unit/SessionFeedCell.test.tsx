/**
 * A cell of the Home feed while its row is moved: with a glide on it stays
 * where it was and lets a transform carry it, otherwise it goes where the list
 * says. The timing is held here, to see what was asked of it.
 */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import type {WithTimingConfig} from 'react-native-reanimated';
import {GLIDE_CONFIG} from '@components/SessionFeed/feedArrival';
import SessionFeedCell, {
  FeedGlideContext,
} from '@components/SessionFeed/SessionFeedCell';

const mockTimings: Array<{to: number; config: WithTimingConfig}> = [];

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  withTiming: (to: number, config: WithTimingConfig) => {
    mockTimings.push({to, config});
    return to;
  },
}));
jest.mock('@hooks/useStyleUtils', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- dictated by Node module shape
  __esModule: true,
  default: () => ({getTop: (top: number) => ({top})}),
}));

/**
 * The cell that holds row `index` of `keys`, which the list puts at `top`.
 * `crossed` are the rows that a glide would take across one that stays.
 */
const cell = (
  keys: string[],
  index: number,
  top: number,
  isOn: boolean,
  crossed?: string[],
) => (
  <FeedGlideContext.Provider
    value={{keys, isOn, crossed: crossed && new Set(crossed)}}>
    <SessionFeedCell index={index} style={{position: 'absolute', top}}>
      <View testID="row" />
    </SessionFeedCell>
  </FeedGlideContext.Provider>
);

/** Where the cell's own view is laid out. */
function getTop() {
  let element = screen.getByTestId('row').parent;
  while (element && typeof element.type !== 'string') {
    element = element.parent;
  }
  return StyleSheet.flatten(element?.props.style as StyleProp<ViewStyle>)?.top;
}

const getGlides = () => mockTimings.map(({to}) => to);

beforeEach(() => {
  mockTimings.length = 0;
});

describe('SessionFeedCell', () => {
  it('goes where the list puts it when nothing arrives', () => {
    render(cell(['a'], 0, 0, false));
    expect(getTop()).toBe(0);

    screen.rerender(cell(['n', 'a'], 1, 400, false));
    expect(getTop()).toBe(400);
    expect(getGlides()).toEqual([]);
  });

  it('stays where it was when its row makes room, and glides the way', () => {
    render(cell(['a'], 0, 0, false));
    screen.rerender(cell(['n', 'a'], 1, 400, true));

    expect(getTop()).toBe(0);
    expect(mockTimings).toEqual([{to: 400, config: GLIDE_CONFIG}]);
    expect(GLIDE_CONFIG.duration).toBe(280);
  });

  it('glides up as well as down', () => {
    render(cell(['a', 'b'], 1, 400, false));
    screen.rerender(cell(['b'], 0, 0, true));

    expect(getTop()).toBe(400);
    expect(getGlides()).toEqual([-400]);
  });

  it('takes a move that comes in steps as one way to go', () => {
    render(cell(['a'], 0, 0, false));
    // The list first goes by a guess of the new card's height.
    screen.rerender(cell(['n', 'a'], 1, 300, true));
    screen.rerender(cell(['n', 'a'], 1, 420, true));

    expect(getTop()).toBe(0);
    expect(getGlides().at(-1)).toBe(420);
  });

  it('keeps what the glide carries once it is over', () => {
    render(cell(['a'], 0, 0, false));
    screen.rerender(cell(['n', 'a'], 1, 400, true));
    screen.rerender(cell(['n', 'a'], 1, 400, false));

    expect(getTop()).toBe(0);
    expect(getGlides()).toEqual([400]);

    // A later move without a glide lands at once: 500 with the 400 carried.
    screen.rerender(cell(['n', 'a'], 1, 500, false));
    expect(getTop()).toBe(100);
    expect(getGlides()).toEqual([400]);
  });

  it('does not glide to the place of another row it is given', () => {
    render(cell(['a', 'b'], 0, 0, true));
    screen.rerender(cell(['a', 'b'], 1, 400, true));

    expect(getTop()).toBe(400);
    expect(getGlides()).toEqual([]);
  });

  it('goes at once where a glide would cross a row that stays', () => {
    render(cell(['a', 'x'], 0, 0, false));
    screen.rerender(cell(['n', 'x', 'a'], 2, 600, true, ['a']));

    expect(getTop()).toBe(600);
    expect(getGlides()).toEqual([]);

    // So does what the list corrects while the row fades in.
    screen.rerender(cell(['n', 'x', 'a'], 2, 640, true, ['a']));
    expect(getTop()).toBe(640);
    expect(getGlides()).toEqual([]);
  });

  it('keeps what earlier glides carried when it does', () => {
    render(cell(['a', 'x'], 0, 0, false));
    screen.rerender(cell(['n', 'a', 'x'], 1, 400, true));
    screen.rerender(cell(['m', 'n', 'x', 'a'], 3, 900, true, ['a']));

    expect(getTop()).toBe(500);
    expect(getGlides()).toEqual([400]);
  });

  it('does not glide when it is new itself', () => {
    render(cell(['n', 'a'], 0, 0, true));
    expect(getTop()).toBe(0);
    expect(getGlides()).toEqual([]);
  });

  it('does not glide when it holds no row', () => {
    render(cell(['a'], 3, 0, true));
    screen.rerender(cell(['a'], 3, 400, true));

    expect(getTop()).toBe(400);
    expect(getGlides()).toEqual([]);
  });
});
