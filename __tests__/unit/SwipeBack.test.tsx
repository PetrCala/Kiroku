/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The swipe that goes back from anywhere on a list, and the photos on a feed
 * card, which take sideways drags for themselves. How a phone settles the two
 * is the gesture handler's part. This is what it's told.
 */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import SwipeBackGestureDetector from '@components/SwipeBackGestureDetector';
import PagerOnIOS from '@components/SwipeBackThroughPager/index.ios';

type MockEvent = {translationX: number; velocityX: number; pointerType: number};
type MockGesture = {
  kind: 'pan' | 'native';
  isEnabled?: boolean;
  startsAt?: number;
  failsAt?: number;
  runsWith?: MockGesture;
  end?: (event: MockEvent) => void;
};

/** The gestures of the last render, the outermost last. */
let mockAttached: MockGesture[] = [];

jest.mock('react-native-gesture-handler', () => ({
  __esModule: true,
  PointerType: {TOUCH: 0, STYLUS: 1, MOUSE: 2},
  Gesture: {
    Pan: () => {
      const pan: MockGesture & Record<string, unknown> = {kind: 'pan'};
      pan.enabled = (isEnabled: boolean) => {
        pan.isEnabled = isEnabled;
        return pan;
      };
      pan.activeOffsetX = (startsAt: number) => {
        pan.startsAt = startsAt;
        return pan;
      };
      pan.failOffsetX = (failsAt: number) => {
        pan.failsAt = failsAt;
        return pan;
      };
      pan.failOffsetY = () => pan;
      pan.onEnd = (end: MockGesture['end']) => {
        pan.end = end;
        return pan;
      };
      return pan;
    },
    Native: () => {
      const native: MockGesture & Record<string, unknown> = {kind: 'native'};
      native.simultaneousWithExternalGesture = (other: MockGesture) => {
        native.runsWith = other;
        return native;
      };
      return native;
    },
  },
  GestureDetector: ({
    gesture,
    children,
  }: {
    gesture: MockGesture;
    children: React.ReactNode;
  }) => {
    mockAttached.push(gesture);
    return children;
  },
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  runOnJS: (callback: unknown) => callback,
}));

// By its full name, or the iOS one would be taken here as well.
const {default: PagerOnAndroidAndWeb} = jest.requireActual<{
  default: typeof PagerOnIOS;
}>('@components/SwipeBackThroughPager/index.tsx');

const goBack = jest.fn();
const attached = (kind: MockGesture['kind']) =>
  mockAttached.filter(gesture => gesture.kind === kind);

beforeEach(() => {
  mockAttached = [];
  goBack.mockClear();
});

describe('the swipe back', () => {
  const release = (event: Partial<MockEvent>) =>
    attached('pan')
      .at(-1)
      ?.end?.({translationX: 0, velocityX: 0, pointerType: 0, ...event});

  beforeEach(() => {
    render(
      <SwipeBackGestureDetector onSwipeBack={goBack}>
        <View />
      </SwipeBackGestureDetector>,
    );
  });

  it('goes back when it went far enough or was fast', () => {
    release({translationX: 40, velocityX: 100});
    expect(goBack).not.toHaveBeenCalled();
    release({translationX: 120});
    release({translationX: 40, velocityX: 900});
    expect(goBack).toHaveBeenCalledTimes(2);
  });

  it('is only for a drag that goes right from the start', () => {
    expect(attached('pan').at(-1)?.startsAt).toBeGreaterThan(0);
    expect(attached('pan').at(-1)?.failsAt).toBeLessThan(0);
  });

  it("isn't for a mouse, whose drag also clicks what it started on", () => {
    release({translationX: 300, velocityX: 900, pointerType: 2});
    expect(goBack).not.toHaveBeenCalled();
  });
});

describe('photos that swipe sideways', () => {
  const onList = (pager: React.ReactElement) => (
    <SwipeBackGestureDetector onSwipeBack={goBack}>
      {pager}
    </SwipeBackGestureDetector>
  );

  it('let it through on iOS, only at the first one', () => {
    const {rerender} = render(
      onList(
        <PagerOnIOS isAtStart>
          <View testID="photos" />
        </PagerOnIOS>,
      ),
    );
    expect(attached('native').at(-1)?.runsWith).toBe(attached('pan').at(-1));

    rerender(
      onList(
        <PagerOnIOS isAtStart={false}>
          <View testID="photos" />
        </PagerOnIOS>,
      ),
    );
    expect(attached('native')).toHaveLength(2);
    expect(attached('native').at(-1)?.runsWith).toBeUndefined();
  });

  it('are left alone on Home, where nothing goes back', () => {
    render(
      <PagerOnIOS isAtStart>
        <View testID="photos" />
      </PagerOnIOS>,
    );
    expect(screen.getByTestId('photos')).toBeTruthy();
    expect(mockAttached).toEqual([]);
  });

  it('are left alone on Android and the web', () => {
    render(
      onList(
        <PagerOnAndroidAndWeb isAtStart>
          <View testID="photos" />
        </PagerOnAndroidAndWeb>,
      ),
    );
    expect(screen.getByTestId('photos')).toBeTruthy();
    expect(attached('native')).toEqual([]);
  });
});
