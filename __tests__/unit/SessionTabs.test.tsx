import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import {useSharedValue} from 'react-native-reanimated';
import type * as Reanimated from 'react-native-reanimated';
import SessionTabs from '@components/DrinkingSessionWindow/SessionTabs';
import type {SessionTab} from '@components/DrinkingSessionWindow/SessionTabs';
import {getTabPosition} from '@components/DrinkingSessionWindow/sessionTabPosition';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import variables from '@styles/variables';
import CONST from '@src/CONST';

const {ADD, DETAILS, TOGETHER} = CONST.SESSION.SCREEN_TABS;

// Worklets' native part can't start in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
// The library's mock hands out a new shared value on every render.
jest.mock('react-native-reanimated', () => {
  const {useRef} = jest.requireActual<typeof React>('react');
  const reanimated = jest.requireActual<typeof Reanimated>(
    'react-native-reanimated/mock',
  );
  return {
    ...reanimated,
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- ES module mock shape
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- ES module mock shape
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    PressableWithFeedback: Pressable,
  };
});

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);

/** The bar on the narrowest phone, inside the screen's margins */
const BAR_WIDTH = 296;
const onTabPress = jest.fn();
const LABELS: Record<SessionTab, string> = {
  [ADD]: 'tabAdd',
  [DETAILS]: 'tabDetails',
  [TOGETHER]: 'tabTogether',
};

function Tabs({
  activeTab,
  isTogether,
}: {
  activeTab: SessionTab;
  isTogether?: boolean;
}) {
  const position = useSharedValue(getTabPosition(activeTab));
  return (
    <SessionTabs
      activeTab={activeTab}
      onTabPress={onTabPress}
      position={position}
      isTogether={isTogether}
    />
  );
}

type MarkStyle = {
  left: number;
  right: string;
  marginRight: number;
  transform: [{translateX: number}];
};

/** Where the mark is in the bar, once it knows how wide that is. */
function getMark(tabs: React.ReactElement) {
  act(() => {
    fireEvent(screen.getByTestId('session-tab-mark'), 'layout', {
      nativeEvent: {layout: {width: BAR_WIDTH}},
    });
  });
  // Outside a device nothing runs again when a shared value changes.
  screen.rerender(tabs);
  const {
    left,
    right,
    marginRight,
    transform: [{translateX}],
  } = StyleSheet.flatten(
    screen.getByTestId('session-tab-mark').props.style as MarkStyle,
  );
  const width =
    BAR_WIDTH - left - (parseFloat(right) / 100) * BAR_WIDTH - marginRight;
  return {width, start: left + translateX};
}

/** Where a tab is, and how wide, when they share the bar. */
function getPlace(index: number, tabCount: number) {
  const room = BAR_WIDTH - 2 * variables.sessionTabsPadding;
  const width = (room - (tabCount - 1) * variables.sessionTabsGap) / tabCount;
  return {
    width,
    start:
      variables.sessionTabsPadding + index * (width + variables.sessionTabsGap),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
});

describe('SessionTabs', () => {
  it('has two on your own, and a third while there is somebody else', () => {
    render(<Tabs activeTab={ADD} />);
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.queryByTestId('session-tab-together')).toBeNull();
    screen.rerender(<Tabs activeTab={ADD} isTogether />);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    fireEvent.press(screen.getByTestId('session-tab-together'));
    expect(onTabPress).toHaveBeenCalledWith(TOGETHER);
  });

  it('says which one is on screen', () => {
    render(<Tabs activeTab={TOGETHER} isTogether />);
    const isSelected = (tab: SessionTab) =>
      screen.queryByRole('tab', {
        name: `liveSessionScreen.${LABELS[tab]}`,
        selected: true,
      }) !== null;
    expect([ADD, DETAILS, TOGETHER].map(isSelected)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it.each([
    [ADD, 0, 2],
    [DETAILS, 1, 2],
    [ADD, 0, 3],
    [DETAILS, 1, 3],
    [TOGETHER, 2, 3],
  ] as const)(
    'has the mark right behind %s, tab %i of %i',
    (tab, index, count) => {
      const tabs = <Tabs activeTab={tab} isTogether={count === 3} />;
      render(tabs);
      const mark = getMark(<Tabs activeTab={tab} isTogether={count === 3} />);
      const place = getPlace(index, count);
      expect(mark.width).toBeCloseTo(place.width);
      expect(mark.start).toBeCloseTo(place.start);
    },
  );
});
