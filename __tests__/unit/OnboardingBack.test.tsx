/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Back in onboarding, with real stack routers nested as the app nests them: it
 * leads to the step before and never out of the modal, whichever step that
 * opened on.
 */
import React from 'react';
import {BackHandler, View} from 'react-native';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {
  createNavigatorFactory,
  NavigationContainer,
  StackRouter,
  useNavigationBuilder,
} from '@react-navigation/native';
import type {
  DefaultNavigatorOptions,
  ParamListBase,
  StackNavigationState,
} from '@react-navigation/native';
import OnboardingScreenLayout from '@components/OnboardingScreenLayout';
import type {OnboardingScreenName} from '@hooks/useOnboardingStep';
import navigationRef from '@libs/Navigation/navigationRef';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';

let mockIsEnabled = true;
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag === 'FIRST_RUN_SETUP' && mockIsEnabled,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));
jest.mock('@userActions/Session', () => ({signOut: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/SignOutConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Pressable/PressableWithoutFeedback', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      accessibilityLabel,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
    }) => (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}
      />
    ),
  };
});

const {TERMS, DISPLAY_NAME, USUAL_DRINKS} = SCREENS.ONBOARDING;
const MODAL = NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR;

type StackProps = DefaultNavigatorOptions<
  ParamListBase,
  string | undefined,
  StackNavigationState<ParamListBase>,
  Record<string, never>,
  Record<string, never>,
  unknown
>;

/** The app's stack without its cards: the screens under the top one stay mounted. */
function BareStack(props: StackProps) {
  const {state, descriptors, NavigationContent} = useNavigationBuilder(
    StackRouter,
    props,
  );
  return (
    <NavigationContent>
      {state.routes.map(({key}) => (
        <React.Fragment key={key}>{descriptors[key].render()}</React.Fragment>
      ))}
    </NavigationContent>
  );
}
type BareNavigator = {
  Navigator: React.ComponentType<{children: React.ReactNode}>;
  Screen: React.ComponentType<{
    name: string;
    component: React.ComponentType<{route: {name: OnboardingScreenName}}>;
  }>;
};
const createBareStack = createNavigatorFactory(
  BareStack,
) as () => BareNavigator;
const Root = createBareStack();
const Inner = createBareStack();

function Step({route}: {route: {name: OnboardingScreenName}}) {
  return (
    <OnboardingScreenLayout screen={route.name} testID={route.name}>
      <View />
    </OnboardingScreenLayout>
  );
}

function Modal() {
  return (
    <Inner.Navigator>
      <Inner.Screen name={TERMS} component={Step} />
      <Inner.Screen name={DISPLAY_NAME} component={Step} />
      <Inner.Screen name={USUAL_DRINKS} component={Step} />
    </Inner.Navigator>
  );
}

function Home() {
  return <View />;
}

/**
 * Opens onboarding over Home, holding these steps and no others. The app is up
 * by then, as when `OnboardingGuard` opens it, so the container's own listener
 * for the hardware button is older than the steps'.
 */
function openOn(...steps: OnboardingScreenName[]) {
  render(
    <NavigationContainer ref={navigationRef}>
      <Root.Navigator>
        <Root.Screen name={SCREENS.HOME} component={Home} />
        <Root.Screen name={MODAL} component={Modal} />
      </Root.Navigator>
    </NavigationContainer>,
  );
  act(() =>
    navigationRef.resetRoot({
      index: 1,
      routes: [
        {name: SCREENS.HOME},
        {
          name: MODAL,
          state: {
            index: steps.length - 1,
            routes: steps.map(name => ({name})),
          },
        },
      ],
    }),
  );
}

const currentScreen = () => navigationRef.getCurrentRoute()?.name;

/** Android asks the listeners from the last one added until one says it's done. */
const listeners: Array<() => boolean | null | undefined> = [];
function pressHardwareBack() {
  act(() => {
    [...listeners].reverse().some(listener => listener() === true);
  });
}

function pressArrow() {
  const arrows = screen.getAllByRole('button', {
    name: 'common.back',
  });
  fireEvent.press(arrows[arrows.length - 1]);
}

beforeEach(() => {
  mockIsEnabled = true;
  listeners.length = 0;
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, listener) => {
      listeners.push(listener);
      return {
        remove: () => {
          listeners.splice(listeners.indexOf(listener), 1);
        },
      };
    });
});

describe.each([
  ['the arrow', pressArrow],
  ['the hardware button', pressHardwareBack],
])('back by %s', (_name, goBack) => {
  it.each([
    ['alone', [USUAL_DRINKS]],
    ['over the first step', [TERMS, USUAL_DRINKS]],
    ['over both', [TERMS, DISPLAY_NAME, USUAL_DRINKS]],
  ])('goes step by step from the drinks step %s', (_stack, steps) => {
    openOn(...steps);
    expect(currentScreen()).toBe(USUAL_DRINKS);

    goBack();
    expect(currentScreen()).toBe(DISPLAY_NAME);

    goBack();
    expect(currentScreen()).toBe(TERMS);
  });

  it('goes from a username step alone to the terms, without the drinks step too', () => {
    mockIsEnabled = false;
    openOn(DISPLAY_NAME);

    goBack();
    expect(currentScreen()).toBe(TERMS);
  });
});

it('has nowhere to go from the first step', () => {
  openOn(TERMS);
  expect(screen.queryByRole('button', {name: 'common.back'})).toBeNull();

  pressHardwareBack();
  expect(currentScreen()).toBe(TERMS);
});
