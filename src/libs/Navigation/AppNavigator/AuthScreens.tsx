import {createStackNavigator} from '@react-navigation/stack';
import React, {memo, useEffect, useMemo, useRef} from 'react';
import {View} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import * as App from '@userActions/App';
import * as Modal from '@userActions/Modal';
import * as Reconnect from '@userActions/Reconnect';
import Timing from '@userActions/Timing';
import * as User from '@userActions/User';
import CONFIG from '@src/CONFIG';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';
import CrashReportingSync from '@components/CrashReportingSync';
import FloatingDeletedSessionBar from '@components/DeletedSessionBar/FloatingDeletedSessionBar';
import GroupListSync from '@components/GroupListSync';
import HeldDrinkRemovalSync from '@components/HeldDrinkRemovalSync';
import HeldSessionDeleteSync from '@components/HeldSessionDeleteSync';
import NearbyBanner from '@components/Nearby/NearbyBanner';
import NearbyManager from '@components/Nearby/NearbyManager';
import OwnSessionHistorySync from '@components/OwnSessionHistorySync';
import PushNotificationManager from '@components/PushNotifications/PushNotificationManager';
import PlusFullScreenHost from '@components/PlusAds/PlusFullScreenHost';
import RecapEndedBar from '@components/RecapEndedBar';
import RefusedWriteAlert from '@components/RefusedWriteAlert';
import WhatsNewHost from '@components/WhatsNew/WhatsNewHost';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import {useBootGateContext} from '@context/global/BootGateContext';
import {AUTH_DATA_INPUTS} from '@libs/BootGate';
import * as HomeLook from '@libs/Plus/homeLook';
import * as Pusher from '@libs/Pusher/pusher';
import * as RecapOpening from '@libs/RecapOpening';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import * as ApiUtils from '@libs/ApiUtils';
import kirokuPusherAuthorizer from '@libs/Pusher/kirokuAuthorizer';
import type ReactComponentModule from '@src/types/utils/ReactComponentModule';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useAutoUpdateTimezone from '@hooks/useAutoUpdateTimezone';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLiveActivity from '@hooks/useLiveActivity';
import useLiveSessionColdStart from '@hooks/useLiveSessionColdStart';
import {useFirebase} from '@context/global/FirebaseContext';
import type {AuthScreensParamList} from '@navigation/types';
import MorningRecapGuard from '@libs/Navigation/guards/MorningRecapGuard';
import OnboardingGuard from '@libs/Navigation/guards/OnboardingGuard';
import PendingFriendInviteGuard from '@libs/Navigation/guards/PendingFriendInviteGuard';
import TermsReConsentGuard from '@libs/Navigation/guards/TermsReConsentGuard';
import getRootNavigatorScreenOptions from './getRootNavigatorScreenOptions';
import BottomTabNavigator from './Navigators/BottomTabNavigator';
import OnboardingModalNavigator from './Navigators/OnboardingModalNavigator';
import RightModalNavigator from './Navigators/RightModalNavigator';
import {
  DayOverviewModalStackNavigator,
  SessionsCalendarModalStackNavigator,
} from './ModalStackNavigators';

// eslint-disable-next-line rulesdir/no-negated-variables
const notFoundScreen = () =>
  require<ReactComponentModule>('@screens/ErrorScreen/NotFoundScreen').default;

const addFriendScreen = () =>
  require<ReactComponentModule>('@screens/Social/AddFriendScreen').default;

const joinSharedSessionScreen = () =>
  require<ReactComponentModule>('@screens/SharedSession/JoinSharedSessionScreen')
    .default;

const joinSessionCodeScreen = () =>
  require<ReactComponentModule>('@screens/SharedSession/JoinSessionCodeScreen')
    .default;

const nearbyMatchScreen = () =>
  require<ReactComponentModule>('@screens/Nearby/NearbyMatchScreen').default;
const acceptSessionInviteScreen = () =>
  require<ReactComponentModule>('@screens/SharedSession/AcceptSessionInviteScreen')
    .default;

const acceptJoinedInviteScreen = () =>
  require<ReactComponentModule>('@screens/JoinedSession/AcceptJoinedInviteScreen')
    .default;

const joinGroupScreen = () =>
  require<ReactComponentModule>('@screens/Groups/JoinGroupScreen').default;

const morningRecapScreen = () =>
  require<ReactComponentModule>('@screens/MorningRecap/MorningRecapScreen')
    .default;

const morningRecapPreviewScreen = () =>
  require<ReactComponentModule>('@screens/MorningRecap/MorningRecapPreviewScreen')
    .default;

const RootStack = createStackNavigator<AuthScreensParamList>();

// The navigators that close by themselves when Escape is pressed must not do
// it under a screen that has its own way out.
const ownEscapeListeners = {
  focus: () => Modal.setDisableDismissOnEscape(true),
  beforeRemove: () => Modal.setDisableDismissOnEscape(false),
};

// We want to delay the re-rendering for components
// that depends on modal visibility until Modal is completely closed and its focused
// When modal screen is focused, update modal visibility in Onyx
// https://reactnavigation.org/docs/navigation-events/

const modalScreenListeners = {
  focus: () => {
    Modal.setModalVisibility(true);
  },
  blur: () => {
    Modal.setModalVisibility(false);
  },
  beforeRemove: () => {
    Modal.setModalVisibility(false);
    Modal.willAlertModalBecomeVisible(false);
  },
  // On iOS the screen follows the finger, with Home behind it.
  gestureStart: () => {
    HomeLook.peekAtHome();
  },
};

// Hears of a touch on any screen before the screen does, and lets it have it.
// Somebody who has begun to do something gets no recap over it, and no screen
// of a release.
const noticeTouch = () => {
  RecapOpening.endChance('touch');
  WhatsNewOpening.noticeTouch();
  return false;
};

function AuthScreensContent() {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {auth} = useFirebase();

  // Keep the stored timezone in sync with the device at login and on foreground.
  useAutoUpdateTimezone();

  // We need to use isSmallScreenWidth for the root stack navigator
  const {
    shouldUseNarrowLayout,
    onboardingIsMediumOrLargerScreenWidth,
    // eslint-disable-next-line rulesdir/prefer-shouldUseNarrowLayout-instead-of-isSmallScreenWidth
    isSmallScreenWidth,
  } = useResponsiveLayout();
  const screenOptions = getRootNavigatorScreenOptions(
    isSmallScreenWidth,
    styles,
    StyleUtils,
  );

  // Report the auth data inputs to the boot splash gate (`useBootGate` in
  // Kiroku). The splash stays up until all three land, so the user sees it
  // continuously until real content can paint: HomeScreen renders on the same
  // two fields, and OnboardingGuard can redirect without flicker. Each input is
  // stamped on its own, so a slow boot's timeline says which one was late.
  // `useCurrentUserData` returns {} (truthy) while loading, so map empty to
  // undefined.
  //
  // The cap on this wait lives in the gate, not here: AuthScreens is
  // lazy-loaded and mounts only after auth resolves, so a timer here could never
  // fire when the chunk-load or mount itself is what stalls (that deadlocked
  // the splash once). This component only supplies the earlier, data-driven
  // signal when it can.
  const currentUserData = useCurrentUserData();
  const hasUserData = !isEmptyObject(currentUserData);
  const hasPreferences = useCurrentUserPreferences() !== undefined;
  const {markReady, markNotReady} = useBootGateContext();
  // On a cold start with a live session, the app opens straight into it. Keep
  // the splash up until that's settled, so Home doesn't flash first.
  const isColdStartRouteResolved = useLiveSessionColdStart();
  // While a session is live, mirror it onto the lock screen (RFC §8). Mounted
  // here so it starts on sign-in and clears on sign-out.
  useLiveActivity();
  useEffect(() => {
    if (hasUserData) {
      markReady('userData');
    }
  }, [hasUserData, markReady]);
  useEffect(() => {
    if (hasPreferences) {
      markReady('preferences');
    }
  }, [hasPreferences, markReady]);
  useEffect(() => {
    if (isColdStartRouteResolved) {
      markReady('coldStartRoute');
    }
  }, [isColdStartRouteResolved, markReady]);
  // Withdraw them on sign-out (AuthScreens unmounts). The gate decides the
  // release once, so this only matters if AuthScreens remounts while the splash
  // is still up and the gate hasn't opened yet.
  useEffect(() => () => markNotReady(AUTH_DATA_INPUTS), [markNotReady]);

  const onboardingModalScreenOptions = useMemo(
    () =>
      screenOptions.onboardingModalNavigator(
        onboardingIsMediumOrLargerScreenWidth,
      ),
    [screenOptions, onboardingIsMediumOrLargerScreenWidth],
  );
  const isInitialRender = useRef(true);

  if (isInitialRender.current) {
    Timing.start(CONST.TIMING.HOMEPAGE_INITIAL_RENDER);
    isInitialRender.current = false;
  }

  useEffect(() => {
    const user = auth?.currentUser;

    // Catch up on whatever was missed while offline or in the background, by
    // replaying the missed updates from the server's update log (see
    // actions/Reconnect).
    const unsubscribeReconnect = Reconnect.subscribeToReconnect();
    Pusher.registerCustomAuthorizer(kirokuPusherAuthorizer);
    Pusher.init({
      appKey: CONFIG.PUSHER.APP_KEY,
      cluster: CONFIG.PUSHER.CLUSTER,
      authEndpoint: `${ApiUtils.getKirokuApiRoot()}/v1/pusher/auth`,
    }).then(() => {
      User.subscribeToUserEvents();
      // Global app config broadcasts on a public channel (no per-user auth), but
      // co-locating the subscription here keeps all Pusher wiring at boot.
      User.subscribeToConfigEvents();
    });

    // Hydrate the signed-in user's data and seed the realtime `lastUpdateID`
    // baseline via GET /v1/app/open. Every cold start does a full open; later
    // reconnects catch up incrementally through `subscribeToReconnect` above.
    App.openApp();

    App.setUpPoliciesAndNavigate(user);

    // These screens also come down with the user still signed in (a render
    // crash, a forced update), so only what the effect above set up goes here.
    // Clearing the user's data is for `SignOutCleanup`.
    return () => {
      unsubscribeReconnect();
      // A socket left open would get every event handler bound a second time
      // on the next mount.
      Pusher.disconnect();
    };

    // Rule disabled because this effect is only for component did mount & will component unmount lifecycle event
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      style={styles.rootNavigatorContainerStyles(shouldUseNarrowLayout)}
      onStartShouldSetResponderCapture={noticeTouch}>
      <RootStack.Navigator screenOptions={screenOptions.centralPaneNavigator}>
        <RootStack.Screen
          name={NAVIGATORS.BOTTOM_TAB_NAVIGATOR}
          options={screenOptions.bottomTab}
          component={BottomTabNavigator}
        />
        <RootStack.Screen
          name={SCREENS.NOT_FOUND}
          options={screenOptions.fullScreen}
          getComponent={notFoundScreen}
        />
        {/* Root level (not RHP) because the same `add/:code` path also has to
            resolve in the public stack for signed-out visitors. */}
        <RootStack.Screen
          name={SCREENS.ADD_FRIEND}
          options={screenOptions.fullScreen}
          getComponent={addFriendScreen}
        />
        {/* Shared sessions (SHARED_SESSIONS). The join link is root level for
            the same reason as `add/:code`: it also resolves in the public
            stack. The code entry and invite acceptance are signed-in only. */}
        <RootStack.Screen
          name={SCREENS.SHARED_SESSION_JOIN}
          options={screenOptions.fullScreen}
          getComponent={joinSharedSessionScreen}
        />
        <RootStack.Screen
          name={SCREENS.SHARED_SESSION_JOIN_CODE}
          options={screenOptions.fullScreen}
          getComponent={joinSessionCodeScreen}
        />
        <RootStack.Screen
          name={SCREENS.SHARED_SESSION_INVITE_ACCEPT}
          options={screenOptions.fullScreen}
          getComponent={acceptSessionInviteScreen}
        />
        <RootStack.Screen
          name={SCREENS.JOINED_SESSION_INVITE_ACCEPT}
          options={screenOptions.fullScreen}
          getComponent={acceptJoinedInviteScreen}
        />
        {/* Groups (GROUPS): the same screen for a group's link, which also
            resolves in the public stack, and for an invite to it. */}
        <RootStack.Screen
          name={SCREENS.GROUP_JOIN}
          options={screenOptions.fullScreen}
          getComponent={joinGroupScreen}
        />
        <RootStack.Screen
          name={SCREENS.GROUP_INVITED}
          options={screenOptions.fullScreen}
          getComponent={joinGroupScreen}
        />
        {/* The morning recap (MORNING_RECAP). Always here, like onboarding:
            each screen decides for itself whether it may be opened. */}
        <RootStack.Screen
          name={SCREENS.RECAP}
          options={screenOptions.morningRecap}
          getComponent={morningRecapScreen}
          listeners={ownEscapeListeners}
        />
        <RootStack.Screen
          name={SCREENS.RECAP_PREVIEW}
          options={screenOptions.morningRecap}
          getComponent={morningRecapPreviewScreen}
          listeners={ownEscapeListeners}
        />
        <RootStack.Screen
          name={SCREENS.NEARBY_MATCH}
          options={screenOptions.fullScreen}
          getComponent={nearbyMatchScreen}
        />
        <RootStack.Screen
          name={NAVIGATORS.RIGHT_MODAL_NAVIGATOR}
          options={screenOptions.rightModalNavigator}
          component={RightModalNavigator}
          listeners={modalScreenListeners}
        />
        <RootStack.Screen
          name={NAVIGATORS.SESSIONS_CALENDAR_NAVIGATOR}
          options={screenOptions.sessionsCalendarNavigator}
          component={SessionsCalendarModalStackNavigator}
        />
        <RootStack.Screen
          name={NAVIGATORS.DAY_OVERVIEW_NAVIGATOR}
          options={screenOptions.dayOverviewNavigator}
          component={DayOverviewModalStackNavigator}
          listeners={modalScreenListeners}
        />
        {/*
          The onboarding modal screen is ALWAYS mounted. Visibility is owned by
          React Navigation focus state, not Onyx. Conditionally mounting on
          `shouldFireOnboarding` causes the screen to disappear synchronously
          the moment `completed_at` lands in Onyx, which kills the dismissal
          transition and produces a Home-flash. Entry is driven by
          `OnboardingGuard`; exit by `navigateAfterOnboarding()`.
        */}
        <RootStack.Screen
          name={NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR}
          options={onboardingModalScreenOptions}
          component={OnboardingModalNavigator}
          listeners={ownEscapeListeners}
        />
      </RootStack.Navigator>
      <FloatingDeletedSessionBar />
      <RecapEndedBar />
      <RefusedWriteAlert />
      <OnboardingGuard />
      <PendingFriendInviteGuard />
      <TermsReConsentGuard />
      <MorningRecapGuard />
    </View>
  );
}

AuthScreensContent.displayName = 'AuthScreensContent';

function AuthScreens() {
  return (
    <>
      <CrashReportingSync />
      <OwnSessionHistorySync />
      <HeldSessionDeleteSync />
      <HeldDrinkRemovalSync />
      <GroupListSync />
      <WhatsNewHost>
        <PlusFullScreenHost>
          <AuthScreensContent />
        </PlusFullScreenHost>
      </WhatsNewHost>
      <PushNotificationManager />
      <NearbyManager />
      <NearbyBanner />
    </>
  );
}

AuthScreens.displayName = 'AuthScreens';

const AuthScreensMemoized = memo(AuthScreens, () => true);
export default AuthScreensMemoized;
