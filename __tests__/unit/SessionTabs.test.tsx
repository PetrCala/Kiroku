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

const {ADD, DETAILS, EVERYONE} = CONST.SESSION.SCREEN_TABS;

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

/** The tabs on the narrowest phone, inside the screen's margins and the bar's */
const ROW_WIDTH = 288;
const onTabPress = jest.fn();
const LABELS: Record<SessionTab, string> = {
  [ADD]: 'tabAdd',
  [DETAILS]: 'tabDetails',
  [EVERYONE]: 'tabEveryone',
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

/** The view that something with an ID of its own is laid out in. */
function getRowOf(testID: string) {
  let row = screen.getByTestId(testID).parent;
  while (row && typeof row.type !== 'string') {
    row = row.parent;
  }
  return row;
}

type Layout = 'Yoga' | 'web';

/**
 * Where the mark and a tab are in the row, once it knows how wide that is. A
 * share of the width that something is from the edge is of the row's inside for
 * Yoga (iOS and Android), and of all of it on web.
 */
function getPlaces(
  tabs: React.ReactElement,
  layout: Layout,
  index: number,
  tabCount: number,
) {
  act(() => {
    fireEvent(screen.getByTestId('session-tab-mark'), 'layout', {
      nativeEvent: {layout: {width: ROW_WIDTH}},
    });
  });
  // Outside a device nothing runs again when a shared value changes.
  screen.rerender(tabs);
  const {padding = 0} =
    StyleSheet.flatten(
      getRowOf('session-tab-mark')?.props.style as {padding?: number},
    ) ?? {};
  const inside = ROW_WIDTH - 2 * padding;
  const {
    left,
    right,
    marginRight,
    transform: [{translateX}],
  } = StyleSheet.flatten(
    screen.getByTestId('session-tab-mark').props.style as MarkStyle,
  );
  const share = parseFloat(right) / 100;
  const gap = variables.sessionTabsGap;
  const tabWidth = (inside - (tabCount - 1) * gap) / tabCount;
  return {
    mark: {
      start: left + translateX,
      width:
        ROW_WIDTH -
        left -
        share * (layout === 'web' ? ROW_WIDTH : inside) -
        marginRight,
    },
    tab: {start: padding + index * (tabWidth + gap), width: tabWidth},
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
    expect(screen.queryByTestId('session-tab-everyone')).toBeNull();
    screen.rerender(<Tabs activeTab={ADD} isTogether />);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    fireEvent.press(screen.getByTestId('session-tab-everyone'));
    expect(onTabPress).toHaveBeenCalledWith(EVERYONE);
  });

  it('says which one is on screen', () => {
    render(<Tabs activeTab={EVERYONE} isTogether />);
    const isSelected = (tab: SessionTab) =>
      screen.queryByRole('tab', {
        name: `liveSessionScreen.${LABELS[tab]}`,
        selected: true,
      }) !== null;
    expect([ADD, DETAILS, EVERYONE].map(isSelected)).toEqual([
      false,
      false,
      true,
    ]);
  });

  describe.each<Layout>(['Yoga', 'web'])('laid out by %s', layout => {
    it.each([
      [ADD, 0, 2],
      [DETAILS, 1, 2],
      [ADD, 0, 3],
      [DETAILS, 1, 3],
      [EVERYONE, 2, 3],
    ] as const)(
      'has the mark right behind %s, tab %i of %i',
      (tab, index, count) => {
        const tabs = () => <Tabs activeTab={tab} isTogether={count === 3} />;
        render(tabs());
        const places = getPlaces(tabs(), layout, index, count);
        expect(places.mark.start).toBeCloseTo(places.tab.start);
        expect(places.mark.width).toBeCloseTo(places.tab.width);
        // Both are counted from the edge of the same view.
        expect(getRowOf('session-tab-mark')).toBe(
          getRowOf(`session-tab-${tab}`),
        );
      },
    );
  });
});
