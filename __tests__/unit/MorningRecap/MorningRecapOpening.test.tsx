/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * The recap while it opens: what stands where at a given moment of the
 * opening, what a tap does, and that the landing is the first screen. The
 * opening's time is set by hand here. How it runs is in useRecapOpening.test.
 */
import {
  configure,
  fireEvent,
  render,
  resetToDefaults,
  screen,
} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import {useSharedValue} from 'react-native-reanimated';
import MorningRecap from '@components/MorningRecap';
import {createDraft, planRecap} from '@libs/MorningRecap';
import type {DrinkKey} from '@src/types/onyx';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';
import type {SampleNight} from '../../utils/morningRecapNights';

let mockIsReducedMotion = false;

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  __esModule: true,
  useReducedMotion: () => mockIsReducedMotion,
}));
jest.mock('@hooks/useAndroidBackButtonHandler', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{
    default: (key: string) => string;
  }>('../../utils/translateEn');
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@components/MorningRecap/EveningLine', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({opening, testID}: {opening?: unknown; testID: string}) => (
      <View testID={testID} opening={opening} />
    ),
  };
});

const KEYS: DrinkKey[] = ['beer', 'wine'];
const onClose = jest.fn();
const skip = jest.fn();

type HostProps = {
  /** Milliseconds into the opening. Left out, it has landed. */
  time?: number;
  sample?: SampleNight;
};

function Host({time, sample = SAMPLE_NIGHTS.fiveDrinks}: HostProps) {
  const clock = useSharedValue(time ?? 0);
  const dawn = useSharedValue(0);
  const plan = planRecap(sample.night, undefined);
  if (!plan) {
    return null;
  }
  return (
    <MorningRecap
      night={sample.night}
      plan={plan}
      draft={createDraft(sample.sessionId)}
      now={sample.now}
      size={{width: 390, height: 763}}
      drinkKeys={KEYS}
      drinksToUnits={undefined}
      opening={{
        time: clock,
        dawn,
        isOpening: time !== undefined,
        isReducedMotion: mockIsReducedMotion,
        skip,
      }}
      onAdd={() => 'ok'}
      onTakeBack={jest.fn()}
      onStepChange={jest.fn()}
      onSave={jest.fn()}
      onClose={onClose}
      onOpenSession={jest.fn()}
    />
  );
}

type Shown = {props: {style?: StyleProp<ViewStyle>; children?: unknown}};
type Nested = Shown & {parent: Nested | null};

function getOpacity(node: Shown): number {
  const opacity = StyleSheet.flatten(node.props.style)?.opacity;
  return typeof opacity === 'number' ? opacity : 1;
}

/** Something on the screen with everything around it, from the inside out. */
function getLayers(element: unknown): Nested[] {
  const layers: Nested[] = [];
  for (let node = element as Nested | null; node; node = node.parent) {
    layers.push(node);
  }
  return layers;
}

/** How visible something is: its own opacity times that of everything around it. */
function getVisibility(testID: string): number {
  return getVisibilityOf(screen.getByTestId(testID));
}

function getVisibilityOf(element: unknown): number {
  return getLayers(element).reduce(
    (visibility, node) => visibility * getOpacity(node),
    1,
  );
}

/** The layers of a stack that are seen at this moment, by the end of their id. */
function getSeen(prefix: string): string[] {
  return screen
    .getAllByTestId(new RegExp(`^${prefix}`))
    .filter(node => getOpacity(node as Shown) === 1)
    .map(node => String((node.props as {testID: string}).testID))
    .map(testID => testID.slice(prefix.length));
}

/** What the running clock reads. */
function readClock(): string {
  const digit = (cell: number) =>
    getSeen(`recap-opening-digit-${cell}-`).join('|');
  return `${digit(0)}${digit(1)}:${digit(3)}${digit(4)}`;
}

/** What the count under the clock says. */
function readCount(): string[] {
  return getSeen('recap-opening-count-').map(own =>
    String(
      (
        screen.getByTestId(`recap-opening-count-${own}`).props.children as {
          props: {children: string};
        }
      ).props.children,
    ),
  );
}

const root = () =>
  screen.getByTestId('morning-recap').props as {
    accessibilityElementsHidden: boolean;
    importantForAccessibility: string;
    onStartShouldSetResponder: () => boolean;
    onResponderRelease?: () => void;
  };

// The whole recap is hidden from screen readers while it opens.
beforeAll(() => configure({defaultIncludeHiddenElements: true}));
afterAll(resetToDefaults);

beforeEach(() => {
  mockIsReducedMotion = false;
  jest.clearAllMocks();
});

describe('the recap while it opens', () => {
  it('starts under "This morning", with the time it is', () => {
    render(<Host time={300} />);
    expect(screen.getByText('This morning')).toBeOnTheScreen();
    expect(screen.getByText('Sat 26 Dec')).toBeOnTheScreen();
    expect(getVisibility('recap-title')).toBe(0);
    expect(readClock()).toBe('09:00');
    render(<Host time={0} />);
    expect(readClock()).toBe('09:12');
  });

  it('runs the clock back and counts the drinks it passes', () => {
    render(<Host time={900} />);
    expect(readClock()).toBe('22:00');
    expect(readCount()).toEqual(['2 drinks logged']);
    expect(getVisibility('recap-title')).toBe(1);
    // Still fading in: the first drink was passed a moment ago.
    expect(getVisibility('recap-opening-count-1')).toBeGreaterThan(0.5);
    // What arrives last isn't there yet.
    expect(getVisibility('recap-cue-label')).toBe(0);
    expect(getVisibility('recap-footer')).toBe(0);
  });

  it('shows one text of each stack at every moment', () => {
    for (let time = 0; time <= 1900; time += 50) {
      const {unmount} = render(<Host time={time} />);
      expect(readClock()).toMatch(/^\d\d:\d\d$/);
      expect(readCount()).toHaveLength(1);
      unmount();
    }
  });

  it('ends as the first screen', () => {
    render(<Host time={1900} />);
    expect(readClock()).toBe('19:35');
    expect(readCount()).toEqual(['5 drinks logged']);
    ['recap-title', 'recap-cue-label', 'recap-footer'].forEach(testID => {
      expect(getVisibility(testID)).toBe(1);
    });
    expect(getVisibilityOf(screen.getByText('This morning'))).toBe(0);
  });

  it('says nothing to a screen reader and takes no button until it lands', () => {
    render(<Host time={900} />);
    expect(root().accessibilityElementsHidden).toBe(true);
    expect(root().importantForAccessibility).toBe('no-hide-descendants');
    expect(
      getLayers(screen.getByTestId('recap-footer')).some(
        node => StyleSheet.flatten(node.props.style)?.pointerEvents === 'none',
      ),
    ).toBe(true);
  });

  it('lands at a tap anywhere, and closes at a tap on the cross', () => {
    render(<Host time={900} />);
    expect(root().onStartShouldSetResponder()).toBe(true);
    root().onResponderRelease?.();
    expect(skip).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('recap-close'));
    expect(skip).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hands the line the same clock', () => {
    render(<Host time={900} />);
    const {opening} = screen.getByTestId('recap-evening-line').props as {
      opening: {rewind: {hits: number[]; duration: number}};
    };
    expect(opening.rewind.duration).toBe(1900);
    expect(opening.rewind.hits).toHaveLength(5);
  });

  it('names the part of the day it is where the user is', () => {
    const at = (now: string) =>
      buildNight({drinks: ['19:35 beer', '23:50 beer'], now});
    render(<Host time={300} sample={at('2026-12-26 13:05')} />);
    expect(screen.getByText('This afternoon')).toBeOnTheScreen();
    render(<Host time={300} sample={at('2026-12-26 18:30')} />);
    expect(screen.getByText('This evening')).toBeOnTheScreen();
  });

  it('only fades with reduced motion: this morning, then the first drink', () => {
    mockIsReducedMotion = true;
    render(<Host time={300} />);
    expect(readClock()).toBe('09:12');
    expect(getVisibility('recap-title')).toBe(0);
    render(<Host time={900} />);
    expect(readClock()).toBe('19:35');
    expect(readCount()).toEqual(['5 drinks logged']);
    expect(getVisibility('recap-footer')).toBe(1);
  });
});

describe('the recap once it has landed', () => {
  it('is the first screen, read out and pressable', () => {
    render(<Host />);
    expect(root().accessibilityElementsHidden).toBe(false);
    expect(root().onStartShouldSetResponder()).toBe(false);
    expect(screen.queryByText('This morning')).not.toBeOnTheScreen();
    expect(screen.queryByTestId(/^recap-opening-/)).not.toBeOnTheScreen();
    expect(screen.getByText('5 drinks logged')).toBeOnTheScreen();
    expect(
      (screen.getByTestId('recap-evening-line').props as {opening?: unknown})
        .opening,
    ).toBeUndefined();
    ['recap-title', 'recap-cue-label', 'recap-footer'].forEach(testID => {
      expect(getVisibility(testID)).toBe(1);
    });
  });
});
