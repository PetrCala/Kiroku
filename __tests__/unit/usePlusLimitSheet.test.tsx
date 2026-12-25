/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The gate in front of what takes Kiroku Plus (docs/premium.md, 4 and 6): when
 * it's open, when the sheet comes up instead, and that what somebody wanted goes
 * on by itself once they have Plus, but never out of nowhere.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {PlusSheetFeature} from '@components/PlusLimitSheet/getPlusLimitTexts';
import PlusLimitGate from '@components/PlusLimitSheet/PlusLimitGate';
import usePlusLimitSheet from '@components/PlusLimitSheet/usePlusLimitSheet';
import Text from '@components/Text';
import {setFrontRoute} from '@libs/Navigation/frontRoute';
import type {FrontRoute} from '@libs/Navigation/frontRoute';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import {buildPlus} from '../utils/plusFixtures';
import type {PlusFixtures, PlusOptions} from '../utils/plusFixtures';

let mockPlus = buildPlus();
let mockIsFocused = true;

const ORIGIN: FrontRoute = {key: 'list-1', name: SCREENS.GROUP.ROOT};
const PLAN_PAGE: FrontRoute = {key: 'plus-1', name: SCREENS.SETTINGS.PLUS};
jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockPlus,
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@components/Text', () => {
  const {Text: ActualText} = jest.requireActual<{Text: unknown}>(
    'react-native',
  );
  return {__esModule: true, default: ActualText};
});
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock(
  '@components/PlusLimitSheet',
  () =>
    jest.requireActual<PlusFixtures>('../utils/plusFixtures').limitSheetMock,
);

const onAllowed = jest.fn();
const ANSWER_MS = 1000;

type GateProps = {
  feature?: PlusSheetFeature;
  count?: number;
  refusedLimit?: number;
};

/** A screen with one thing to do, which the server can refuse. */
function Gate({feature = 'OWN_CREWS', count, refusedLimit}: GateProps) {
  const {ask, show, limit, sheet} = usePlusLimitSheet<string>(feature);
  return (
    <>
      <Text testID="limit">{String(limit)}</Text>
      <Text testID="ask" onPress={() => ask('wish', count, onAllowed)}>
        Ask
      </Text>
      <Text
        testID="refuse"
        onPress={() => {
          if (!show('wish', refusedLimit)) {
            onAllowed('refused');
          }
        }}>
        Refuse
      </Text>
      <PlusLimitGate sheet={sheet} onGoOn={onAllowed} />
    </>
  );
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const wait = (time: number) => act(() => jest.advanceTimersByTime(time));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockPlus = buildPlus();
  mockIsFocused = true;
  setFrontRoute(ORIGIN);
});
afterEach(() => jest.useRealTimers());

describe('the gate', () => {
  it('is open while there is room', () => {
    render(<Gate count={0} />);
    press('ask');
    expect(onAllowed).toHaveBeenCalledWith('wish');
    expect(screen.queryByTestId('limit-sheet')).toBeNull();
  });

  it('opens the sheet at the limit', () => {
    render(<Gate count={1} />);
    press('ask');
    expect(onAllowed).not.toHaveBeenCalled();
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent('OWN_CREWS 1');

    press('limit-not-now');
    expect(screen.queryByTestId('limit-sheet')).toBeNull();
  });

  it('opens the sheet for something that is all Plus', () => {
    render(<Gate feature="CUSTOM_PALETTE" />);
    press('ask');
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent(
      'CUSTOM_PALETTE 0',
    );
  });

  it.each([
    ['the plan is off', {isPlanOn: false}],
    ['nobody knows yet whether they have Plus', {isKnown: false}],
    ['they have Plus', {hasPlus: true}],
    [
      'they have just paid and the server has not heard',
      {hasPlus: true, hasServerPlus: false},
    ],
    [
      'the feature is free',
      {override: {features: {OWN_CREWS: {treatment: 'free'}}}},
    ],
  ])('is open when %s', (_name, options) => {
    mockPlus = buildPlus(options);
    render(<Gate count={5} />);
    press('ask');
    expect(onAllowed).toHaveBeenCalledWith('wish');
    expect(screen.queryByTestId('limit-sheet')).toBeNull();
  });

  it('tells how many there can be', () => {
    const {rerender} = render(<Gate />);
    expect(screen.getByTestId('limit')).toHaveTextContent('1');
    mockPlus = buildPlus({hasPlus: true, hasServerPlus: false});
    rerender(<Gate />);
    expect(screen.getByTestId('limit')).toHaveTextContent('20');
    mockPlus = buildPlus({isPlanOn: false, hasPlus: true});
    rerender(<Gate />);
    expect(screen.getByTestId('limit')).toHaveTextContent('20');
  });
});

describe("the server's no", () => {
  it('opens the sheet with the limit it named', () => {
    render(<Gate count={0} refusedLimit={3} />);
    press('refuse');
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent('OWN_CREWS 3');
  });

  it.each<[string, PlusOptions, PlusSheetFeature]>([
    ['the plan is off', {isPlanOn: false}, 'OWN_CREWS'],
    ['they have Plus', {hasPlus: true}, 'OWN_CREWS'],
    // Shared sessions are for now, so their gate does nothing.
    ['the feature is free', {}, 'SHARED_SESSION_PEOPLE'],
  ])('is an error like any other when %s', (_name, options, feature) => {
    mockPlus = buildPlus(options);
    render(<Gate feature={feature} refusedLimit={5} />);
    press('refuse');
    expect(onAllowed).toHaveBeenCalledWith('refused');
    expect(screen.queryByTestId('limit-sheet')).toBeNull();
  });
});

/** The app shows another screen now, over the one that asked. */
const moveTo = (route: FrontRoute) => act(() => setFrontRoute(route));

describe('what they wanted', () => {
  const props = {count: 1};
  /**
   * To the plan's page from the sheet, and back with whatever they did there.
   * `onTheWay` happens before they're back.
   */
  function goAndReturn(
    options: Parameters<typeof buildPlus>[0],
    onTheWay?: () => void,
  ) {
    const view = render(<Gate count={props.count} />);
    press('ask');
    press('limit-see-plus');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('limit_sheet'),
    );
    expect(screen.queryByTestId('limit-sheet')).toBeNull();
    const update = (next: () => void) => {
      next();
      view.rerender(<Gate count={props.count} />);
    };
    moveTo(PLAN_PAGE);
    update(() => {
      mockIsFocused = false;
    });
    update(() => {
      mockPlus = buildPlus(options);
    });
    wait(ANSWER_MS);
    onTheWay?.();
    expect(onAllowed).not.toHaveBeenCalled();
    moveTo(ORIGIN);
    update(() => {
      mockIsFocused = true;
    });
    return update;
  }

  it('goes on by itself when they come back with Plus, once', () => {
    goAndReturn({hasPlus: true});
    wait(ANSWER_MS);
    expect(onAllowed.mock.calls).toEqual([['wish']]);
    wait(60 * ANSWER_MS);
    expect(onAllowed).toHaveBeenCalledTimes(1);
  });

  it('waits a moment for the server to hear of it', () => {
    const update = goAndReturn({hasPlus: true, hasServerPlus: false});
    wait(5 * ANSWER_MS);
    expect(onAllowed).not.toHaveBeenCalled();
    update(() => {
      mockPlus = buildPlus({hasPlus: true});
    });
    wait(ANSWER_MS);
    expect(onAllowed).toHaveBeenCalledTimes(1);
  });

  it('does not go on much later', () => {
    const update = goAndReturn({hasPlus: true, hasServerPlus: false});
    wait(60 * ANSWER_MS);
    update(() => {
      mockPlus = buildPlus({hasPlus: true});
    });
    wait(ANSWER_MS);
    expect(onAllowed).not.toHaveBeenCalled();
  });

  it('does not go on again, however often they leave and return', () => {
    const update = goAndReturn({hasPlus: true});
    wait(ANSWER_MS);
    [PLAN_PAGE, ORIGIN, PLAN_PAGE, ORIGIN].forEach(route => {
      moveTo(route);
      update(() => {
        mockIsFocused = route === ORIGIN;
      });
      wait(ANSWER_MS);
    });
    expect(onAllowed).toHaveBeenCalledTimes(1);
  });

  it.each<[string, FrontRoute]>([
    ['another one', {key: 'home-1', name: SCREENS.HOME}],
    // The same screen, but not the one they asked on.
    ['one like it', {...ORIGIN, key: 'list-2'}],
    [
      'one that is only just opening',
      {
        key: 'panel-1',
        name: 'RightModalNavigator',
        params: {screen: 'Settings', params: {screen: SCREENS.SETTINGS.ROOT}},
      },
    ],
  ])('is forgotten when they see another screen: %s', (_name, other) => {
    goAndReturn({hasPlus: true}, () => {
      moveTo(other);
      moveTo(PLAN_PAGE);
    });
    wait(ANSWER_MS);
    expect(onAllowed).not.toHaveBeenCalled();
  });

  it("isn't forgotten while the plan's page is only just opening", () => {
    goAndReturn({hasPlus: true}, () =>
      moveTo({
        key: 'panel-1',
        name: 'RightModalNavigator',
        params: {screen: 'Settings', params: {screen: SCREENS.SETTINGS.PLUS}},
      }),
    );
    wait(ANSWER_MS);
    expect(onAllowed).toHaveBeenCalledTimes(1);
  });

  it.each([
    [9, 1],
    [10, 0],
  ])('on the plan for %i minutes goes on %i times', (minutes, times) => {
    goAndReturn({hasPlus: true}, () => wait(minutes * 60 * 1000));
    wait(ANSWER_MS);
    expect(onAllowed).toHaveBeenCalledTimes(times);
  });

  it('is forgotten when they come back without it', () => {
    const update = goAndReturn({});
    wait(ANSWER_MS);
    update(() => {
      mockPlus = buildPlus({hasPlus: true});
    });
    wait(ANSWER_MS);
    expect(onAllowed).not.toHaveBeenCalled();
  });

  it('is forgotten when they move on to another screen', () => {
    const update = goAndReturn({hasPlus: true, hasServerPlus: false});
    update(() => {
      mockIsFocused = false;
    });
    update(() => {
      mockPlus = buildPlus({hasPlus: true});
    });
    update(() => {
      mockIsFocused = true;
    });
    wait(ANSWER_MS);
    expect(onAllowed).not.toHaveBeenCalled();
  });

  it('is forgotten after "Not now"', () => {
    const view = render(<Gate count={1} />);
    press('ask');
    press('limit-not-now');
    mockIsFocused = false;
    view.rerender(<Gate count={1} />);
    mockPlus = buildPlus({hasPlus: true});
    mockIsFocused = true;
    view.rerender(<Gate count={1} />);
    wait(ANSWER_MS);
    expect(onAllowed).not.toHaveBeenCalled();
  });
});
