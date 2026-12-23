import getModalFlowBeneath from '@libs/Navigation/getModalFlowBeneath';
import getPreviousScreenName from '@libs/Navigation/getPreviousScreenName';
import type {State} from '@libs/Navigation/types';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';

type FakeRoute = {
  name: string;
  state?: FakeState;
};

type FakeState = {
  index?: number;
  routes: FakeRoute[];
};

/**
 * Wraps an innermost DrinkingSession stack in the real navigator nesting
 * (RootStack → RightModal → DrinkingSession-modal) so the descent under test
 * mirrors production.
 */
function rootStateWithDrinkingSessionStack(routes: FakeRoute[]): State {
  const state: FakeState = {
    index: 1,
    routes: [
      {name: 'BottomTabNavigator', state: {index: 0, routes: [{name: 'Home'}]}},
      {
        name: 'RightModalNavigator',
        state: {
          index: 0,
          routes: [{name: 'RightModal_DrinkingSession', state: {routes}}],
        },
      },
    ],
  };
  return state;
}

describe('getPreviousScreenName', () => {
  it('returns the summary when an edit screen was opened through it', () => {
    const state = rootStateWithDrinkingSessionStack([
      {name: SCREENS.DRINKING_SESSION.SUMMARY},
      {name: SCREENS.DRINKING_SESSION.EDIT},
    ]);

    expect(getPreviousScreenName(state)).toBe(SCREENS.DRINKING_SESSION.SUMMARY);
  });

  it('returns undefined when the edit screen is the only one in its stack', () => {
    const state = rootStateWithDrinkingSessionStack([
      {name: SCREENS.DRINKING_SESSION.EDIT},
    ]);

    expect(getPreviousScreenName(state)).toBeUndefined();
  });
});

describe('getModalFlowBeneath', () => {
  const {NOTIFICATION_CENTER, DRINKING_SESSION} = SCREENS.RIGHT_MODAL;
  const summary: FakeRoute = {
    name: DRINKING_SESSION,
    state: {routes: [{name: SCREENS.DRINKING_SESSION.SUMMARY}]},
  };
  const home: FakeRoute = {
    name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR,
    state: {index: 0, routes: [{name: 'Home'}]},
  };
  const getState = (...routes: FakeRoute[]) =>
    ({index: 0, routes}) as FakeState as State;
  const modal = (...routes: FakeRoute[]): FakeRoute => ({
    name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
    state: {routes},
  });

  it('is the flow that opened the top one inside the same modal', () => {
    expect(
      getModalFlowBeneath(
        getState(home, modal({name: NOTIFICATION_CENTER}, summary)),
      ),
    ).toBe(NOTIFICATION_CENTER);
  });

  it('is only the one right underneath', () => {
    expect(
      getModalFlowBeneath(
        getState(
          home,
          modal({name: NOTIFICATION_CENTER}, {name: 'Profile'}, summary),
        ),
      ),
    ).toBe('Profile');
  });

  it('is nothing when the modal was opened over something else', () => {
    expect(getModalFlowBeneath(getState(home, modal(summary)))).toBeUndefined();
    expect(
      getModalFlowBeneath(
        getState(home, {name: 'DayOverview_Root'}, modal(summary)),
      ),
    ).toBeUndefined();
    expect(getModalFlowBeneath(getState(home))).toBeUndefined();
    expect(getModalFlowBeneath(undefined)).toBeUndefined();
  });
});
