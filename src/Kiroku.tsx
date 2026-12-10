import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {NativeEventSubscription} from 'react-native';
import {AppState, Linking, Platform, StyleSheet, View} from 'react-native';
import Onyx, {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import SplashScreenStateContext from '@context/global/SplashScreenStateContext';
import BootGateContext from '@context/global/BootGateContext';
import {useConfig} from '@context/global/ConfigContext';
import Navigation from './libs/Navigation/Navigation';
import NavigationRoot from './libs/Navigation/NavigationRoot';
import SplashScreenHider from './components/SplashScreenHider';
import Log from './libs/Log';
import migrateOnyx from './libs/migrateOnyx';
import BootSplash from './libs/BootSplash';
import * as ActiveClientManager from './libs/ActiveClientManager';
import * as UserUtils from './libs/UserUtils';
import Visibility from './libs/Visibility';
import ONYXKEYS from './ONYXKEYS';
import type {Route} from './ROUTES';
import {updateLastRoute} from './libs/actions/App';
import * as Subscriptions from './libs/actions/Subscriptions';
import setCrashlyticsUserId from './libs/setCrashlyticsUserId';
import {checkIfUnderMaintenance} from './libs/Maintenance';
import {validateAppVersion} from './libs/Validation';
import UnderMaintenanceModal from './components/Modals/UnderMaintenanceModal';
import UpdateAppModal from './components/UpdateAppModal';
import ForceUpdateModal from './components/Modals/ForceUpdateModal';
import VerifyEmailModal from './components/VerifyEmailModal';
import AccountSuspendedModal from './components/Modals/AccountSuspendedModal';
import FullScreenLoadingIndicator from './components/FullscreenLoadingIndicator';
import DevMenuButton from './components/DevMenuButton';
import useNativeAppearanceSync from './hooks/useNativeAppearanceSync';
import useCurrentUserData from './hooks/useCurrentUserData';
import useBootGate from './hooks/useBootGate';
import colors from './styles/theme/colors';
import CONST from './CONST';

// Painted on top of NavigationRoot but below SplashScreenHider (zIndex 20)
// while the splash is up, so any one-frame mount lag in SplashScreenHider's
// tree can never expose React Navigation's white appBG. Plain View only
// — every JS-rendered child has its own first-paint lag, so the guard
// contributes the color, not the logo. The native loadingView covers the
// logo until SplashScreenHider catches up.
const splashGuardStyle = {
  ...StyleSheet.absoluteFillObject,
  backgroundColor: colors.yellowStrong,
  zIndex: 19,
};

Onyx.registerLogger(({level, message}) => {
  if (level === 'alert') {
    Log.alert(message);
    console.error(message);
  } else {
    Log.info(message);
  }
});

const SplashScreenHiddenContext = React.createContext({});

function Kiroku() {
  const {auth} = useFirebase();
  const appStateChangeListener = useRef<NativeEventSubscription | null>(null);
  const {splashScreenState, setIsLogoHandoffActive} = useContext(
    SplashScreenStateContext,
  );
  const [lastVisitedPath] = useOnyx(ONYXKEYS.LAST_VISITED_PATH);
  const [lastRoute] = useOnyx(ONYXKEYS.LAST_ROUTE);
  const [loadingText] = useOnyx(ONYXKEYS.APP_LOADING_TEXT);
  const [initialUrl, setInitialUrl] = useState<string | null>(null);
  const [hasCheckedAutoLogin] = useOnyx(ONYXKEYS.HAS_CHECKED_AUTO_LOGIN);
  const [preferredTheme, preferredThemeMetadata] = useOnyx(
    ONYXKEYS.PREFERRED_THEME,
  );

  // Keep the native interface style in sync with the chosen theme so native,
  // system-drawn surfaces (most visibly the iOS Liquid Glass tab bar's moving
  // selection capsule) don't render their light variant over the dark theme.
  useNativeAppearanceSync();

  const {config} = useConfig();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  // An admin ban pushes `banned: true` onto the signed-in user's own record
  // (Kiroku #1238); lock the app out immediately rather than waiting for the
  // Firebase token to expire.
  const currentUserData = useCurrentUserData();
  const isAccountSuspended =
    isAuthenticated && currentUserData?.banned === true;
  const [authenticationChecked, setAuthenticationChecked] = useState(false);
  const [isUnderMaintenance, setIsUnderMaintenance] = useState<boolean>(false);
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);
  const [updateRequiredFromConfig, setUpdateRequiredFromConfig] =
    useState<boolean>(false);
  const [updateRequiredFromBackend] = useOnyx(ONYXKEYS.UPDATE_REQUIRED);
  const updateRequired =
    updateRequiredFromConfig || !!updateRequiredFromBackend;
  const [shouldShowVerifyEmailModal, setShouldShowVerifyEmailModal] =
    useState<boolean>(false);
  const [shouldShowUpdateModal, setShouldShowUpdateModal] =
    useState<boolean>(false);

  // Non-gate context for the stuck-splash report. Read through a ref by the
  // gate, and only when that report fires.
  const getSplashDiagnostics = useCallback(
    () => ({
      hasCheckedAutoLogin,
      preferredThemeStatus: preferredThemeMetadata.status,
      shouldShowVerifyEmailModal,
      updateRequired,
      updateAvailable,
      preferredTheme,
      lastVisitedPath,
    }),
    [
      hasCheckedAutoLogin,
      preferredThemeMetadata.status,
      shouldShowVerifyEmailModal,
      updateRequired,
      updateAvailable,
      preferredTheme,
      lastVisitedPath,
    ],
  );
  const {
    shouldHideSplash,
    canDissolveNativeSplash,
    isReady: isBootGateReady,
    markReady,
    markAuth,
    markOnyxMigrated,
    onSplashHidden,
    contextValue: bootGateContextValue,
  } = useBootGate({getDiagnostics: getSplashDiagnostics});
  const isNavigationReady = isBootGateReady('navigation');
  const isOnyxMigrated = isBootGateReady('onyxMigrated');

  // const isAuthenticated = useMemo(() => !!(auth.currentUser ?? null), [auth]);
  // const autoAuthState = useMemo(() => session?.autoAuthState ?? '', [session]);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(user => {
      setIsAuthenticated(!!user);
      setAuthenticationChecked(true);
      markAuth(!!user);

      if (user?.uid) {
        Subscriptions.identify(user.uid);
      }

      // Re-evaluate on every auth change: sign-out must drop the modal so it
      // doesn't reappear over the public stack after the user taps "Sign out"
      // from inside VerifyEmailModal itself.
      setShouldShowVerifyEmailModal(UserUtils.shouldShowVerifyEmailModal(user));
    });

    return () => unsubscribe();
  }, [auth, markAuth]);

  useEffect(() => {
    if (!config) {
      return;
    }
    const underMaintenance: boolean = checkIfUnderMaintenance(
      config?.maintenance,
    );
    const versionValidationResult = validateAppVersion(config.app_settings);
    const newUpdateAvailable = !!versionValidationResult?.updateAvailable;
    const newUpdateRequired = !versionValidationResult.success;
    const newShouldShowUpdateModal =
      !shouldShowVerifyEmailModal &&
      UserUtils.shouldShowUpdateModal(newUpdateAvailable, newUpdateRequired);

    setIsUnderMaintenance(underMaintenance);
    setUpdateAvailable(newUpdateAvailable);
    setUpdateRequiredFromConfig(newUpdateRequired);
    setShouldShowUpdateModal(newShouldShowUpdateModal);
  }, [config, shouldShowVerifyEmailModal]);

  // authenticationChecked (Firebase onAuthStateChanged) is an alternative to
  // hasCheckedAutoLogin so that navigating directly to /auth (bypassing
  // InitialScreen, which is the normal setter) still initializes the app.
  // HAS_CHECKED_AUTO_LOGIN initialises to `false` in initialKeyStates (not
  // null/undefined), so treat `=== true` as the "set" gate before falling back.
  // The splash itself waits on auth alone (see `@libs/BootGate`).
  const shouldInit =
    isNavigationReady &&
    (hasCheckedAutoLogin === true || authenticationChecked);

  // Onyx has hydrated PREFERRED_THEME, so the first frame uses the stored theme.
  const isThemeReady = preferredThemeMetadata.status === 'loaded';
  useEffect(() => {
    if (!isThemeReady) {
      return;
    }
    markReady('theme');
  }, [isThemeReady, markReady]);

  // A required update replaces the entire app tree via the early return below,
  // so SplashScreenHider never mounts to hide the native splash. Do it here,
  // and tell the gate the splash is gone so its deadlines stand down.
  useEffect(() => {
    if (!updateRequired) {
      return;
    }
    BootSplash.hide().then(onSplashHidden);
  }, [updateRequired, onSplashHidden]);

  const initializeClient = () => {
    if (!Visibility.isVisible()) {
      return;
    }

    ActiveClientManager.init();
  };

  const setNavigationReady = useCallback(() => {
    markReady('navigation');

    // Navigate to any pending routes now that the NavigationContainer is ready
    Navigation.setIsNavigationReady();
  }, [markReady]);

  // The gate (`useBootGate`) decides when the splash may go, deadlines
  // included; <SplashScreenHider /> below plays it out. It calls
  // BootSplash.hide() as soon as the gate allows (`canDissolveNativeSplash`)
  // and its own logo is in place, which dissolves the native splash (the iOS
  // storyboard subview, the Android dialog) over 250ms onto the matching JS
  // overlay. On iOS that transition also forces the React tree underneath to
  // render, masking Fabric's incremental mounting cascade. The overlay then
  // covers the app alone until the release.
  const onSplashHide = useCallback(() => {
    onSplashHidden();
    // The logo handoff (if any) is finished once the splash is hidden. Clear
    // the flag so a later logout remount of InitialScreen plays its assembly
    // entrance again; the InitialScreen logo that just received the handoff is
    // already latched-settled, so it ignores the change.
    setIsLogoHandoffActive(false);
  }, [onSplashHidden, setIsLogoHandoffActive]);

  useLayoutEffect(() => {
    // Initialize this client as being an active client
    ActiveClientManager.init();

    // Used for the offline indicator appearing when someone is offline
    // NetworkConnection.subscribeToNetInfo(); // TODO enable this
  }, []);

  // Log the platform and config to debug .env issues
  useEffect(() => {
    Log.info('App launched', false, {Platform});
  }, []);

  useEffect(() => {
    // Run any Onyx schema migrations and then continue loading the main app.
    // `migrateOnyx` already swallows its own failures and caps itself with a
    // timeout, but this gate holds the whole navigator, so catch here too: a
    // rejection that somehow escaped must still open the app rather than pin
    // the splash until the force-hide net reveals an empty tree.
    // Delivered push notifications are cleared natively whenever the app comes
    // to the foreground (SceneDelegate / MainActivity), signed in or not.
    migrateOnyx()
      .then(markOnyxMigrated)
      .catch(() => markOnyxMigrated('failed'));

    appStateChangeListener.current = AppState.addEventListener(
      'change',
      initializeClient,
    );

    // If the app is opened from a deep link, get the session ID (if exists) from the deep link and navigate to the session
    Linking.getInitialURL().then(url => {
      setInitialUrl(url);
      // DrinkingSession.openSessionFromDeepLink(url ?? '');// Report.openReportFromDeepLink
    });

    // Open ession from a deep link (only mobile native)
    // Linking.addEventListener('url', state => {
    //   // DrinkingSession.openSessionFromDeepLink(state.url); // Report.openReportFromDeepLink
    // });

    return () => {
      if (!appStateChangeListener.current) {
        return;
      }
      appStateChangeListener.current.remove();
    };
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!isNavigationReady || !lastRoute) {
      return;
    }
    updateLastRoute('');
    Navigation.navigate(lastRoute as Route);
    // Disabling this rule because we only want it to run on the first render.
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, [isNavigationReady]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    setCrashlyticsUserId(auth?.currentUser?.uid ?? '-1');
  }, [isAuthenticated, auth?.currentUser?.uid]);

  if (updateRequired) {
    return <ForceUpdateModal />;
  }

  // Always render the splash guard and SplashScreenHider, even before
  // Onyx has migrated. Returning `null` before isOnyxMigrated would
  // commit an empty tree, and the React surface would still transition
  // to "Running" stage on that empty commit, leaving the guard +
  // SplashScreenHider unmounted while the native loadingView starts to
  // dissolve. Gate only the heavier subtree (NavigationRoot + modals)
  // on isOnyxMigrated.
  return (
    <BootGateContext.Provider value={bootGateContextValue}>
      {isOnyxMigrated && (
        <>
          {loadingText ? (
            <FullScreenLoadingIndicator loadingText={loadingText} />
          ) : (
            isUnderMaintenance && <UnderMaintenanceModal config={config} />
          )}

          {shouldInit &&
            (isAccountSuspended ? (
              // A suspended account supersedes every other gate — the only
              // affordance is sign-out.
              <AccountSuspendedModal />
            ) : (
              <>
                {shouldShowVerifyEmailModal && <VerifyEmailModal />}
                {shouldShowUpdateModal && <UpdateAppModal />}
                {/* // TODO show shared session invites here */}
              </>
            ))}

          <NavigationRoot
            onReady={setNavigationReady}
            authenticated={isAuthenticated}
            lastVisitedPath={lastVisitedPath as Route}
            initialUrl={initialUrl}
          />
          {/*
            Dev-only floating button that opens the Test Tools modal. Painted
            over NavigationRoot but declared before the splash guard/hider
            below, so the splash still covers it during boot. Renders null in
            production via its own `isDevelopment` gate.
          */}
          <DevMenuButton />
        </>
      )}
      {/*
        Guard layer between NavigationRoot and SplashScreenHider. Hides
        NavigationContainer's white appBG during any frame where
        SplashScreenHider's tree lags first paint. Unmounted as soon as
        shouldHideSplash flips, under the still opaque overlay, so the
        overlay's exit reveals the real content underneath.
      */}
      {splashScreenState !== CONST.BOOT_SPLASH_STATE.HIDDEN &&
        !shouldHideSplash && (
          <View pointerEvents="none" style={splashGuardStyle} />
        )}
      {splashScreenState !== CONST.BOOT_SPLASH_STATE.HIDDEN && (
        <SplashScreenHider
          shouldHideSplash={shouldHideSplash}
          canDissolveNativeSplash={canDissolveNativeSplash}
          onHide={onSplashHide}
        />
      )}
    </BootGateContext.Provider>
  );
}

export default Kiroku;
export {SplashScreenHiddenContext};
