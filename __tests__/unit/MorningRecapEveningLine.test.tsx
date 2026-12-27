/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the morning recap's line does as drinks are added and taken back. Where
 * things sit is covered in MorningRecapLineLayout.test.ts, and how they move
 * can only be seen on a screen.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import type Reanimated from 'react-native-reanimated';
import EveningLine from '@components/MorningRecap/EveningLine';
import type {RecapLineModel} from '@components/MorningRecap/types';
import CONST from '@src/CONST';

const HOUR = 60 * 60 * 1000;
const FROM = Date.UTC(2026, 11, 25, 19);
const LABEL = 'The evening: 23:50 strong shot';

let mockIsReducedMotion = false;

// The worklets' native part can't start in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  __esModule: true,
  useReducedMotion: () => mockIsReducedMotion,
}));

/** A line from 19 to 03 with a drink at 23:50 and this many added after it. */
function getModel(addedCount: number): RecapLineModel {
  const last = FROM + 4.8 * HOUR;
  const added = Array.from({length: addedCount}, (_, index) => ({
    id: String(index + 1),
    key: CONST.DRINKS.KEYS.BEER,
    ts: last + ((index + 1) * 3 * HOUR) / addedCount,
    stretch: 0,
  }));
  return {
    from: FROM,
    to: FROM + 8 * HOUR,
    hours: [19, 20, 21, 22, 23, 0, 1, 2, 3].map((hour, index) => ({
      ts: FROM + index * HOUR,
      label: String(hour).padStart(2, '0'),
    })),
    hoursUntilNow: [],
    groups: [{ts: last, keys: [CONST.DRINKS.KEYS.STRONG_SHOT]}],
    stretches: [{type: 'after', afterGroup: 0, from: last}],
    added,
    reachedGroup: 0,
    reachedStretch: 1,
    hasCurrentGroup: true,
    askedStretch: 0,
    end: added.at(-1)?.ts ?? last,
  };
}

function Line({addedCount}: {addedCount: number}) {
  return (
    <EveningLine
      model={getModel(addedCount)}
      containerWidth={390}
      accessibilityLabel={LABEL}
    />
  );
}

/** The added marks on the line, those on their way out included. */
function getAddedMarks(): string[] {
  return screen
    .getAllByTestId(/^recap-mark-(added|pill)/, {includeHiddenElements: true})
    .map(({props}) => String((props as {testID: string}).testID));
}

describe('EveningLine', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockIsReducedMotion = false;
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('is one picture with a label to a screen reader', () => {
    render(<Line addedCount={0} />);
    expect(screen.getByRole('image', {name: LABEL})).toBeOnTheScreen();
  });

  it('keeps the marks a pill takes in until they have closed up into it', () => {
    render(<Line addedCount={4} />);
    expect(getAddedMarks()).toHaveLength(4);

    screen.rerender(<Line addedCount={5} />);
    expect(screen.getByText('+4')).toBeOnTheScreen();
    expect(getAddedMarks().sort()).toEqual([
      'recap-mark-added-1',
      'recap-mark-added-2',
      'recap-mark-added-3',
      'recap-mark-added-4',
      'recap-mark-added-5',
      'recap-mark-pill-0',
    ]);

    act(() => jest.advanceTimersByTime(400));
    expect(getAddedMarks().sort()).toEqual([
      'recap-mark-added-5',
      'recap-mark-pill-0',
    ]);
  });

  it('opens the pill again when a drink is taken back', () => {
    render(<Line addedCount={5} />);
    screen.rerender(<Line addedCount={4} />);
    expect(screen.queryByText('+4')).not.toBeOnTheScreen();
    expect(getAddedMarks()).toHaveLength(4);
  });

  it('swaps marks for the pill at once with reduced motion', () => {
    mockIsReducedMotion = true;
    render(<Line addedCount={4} />);
    screen.rerender(<Line addedCount={5} />);
    expect(getAddedMarks()).toHaveLength(2);
  });
});
