import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useConfig} from '@context/global/ConfigContext';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useFeatureFlag from '@hooks/useFeatureFlag';
import {
  getOnboardingLastVisitedPath,
  hasAcceptedCurrentTerms,
  hasCompletedOnboarding,
} from '@libs/OnboardingSelectors';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {Route} from '@src/ROUTES';

type OnboardingFlowState = {
  /** Whether enough state is loaded to decide if onboarding should fire. */
  isReady: boolean;

  /** True when the navigator should be mounted for the current user. */
  shouldFireOnboarding: boolean;

  /** The route to land on when onboarding mounts. Null when no step applies. */
  currentOnboardingRoute: Route | null;

  /**
   * Last onboarding path the user visited, used to resume progress. Undefined
   * when only the usual drinks step is left, which is never stored as a path.
   */
  lastVisitedPath: string | undefined;

  /** Honors `CONFIG.SKIP_ONBOARDING` — dev/E2E escape hatch. */
  skipOnboarding: boolean;
};

function useOnboardingFlow(): OnboardingFlowState {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {config} = useConfig();
  const isFirstRunSetupEnabled = useFeatureFlag('FIRST_RUN_SETUP');
  // Positive proof that THIS session's `app/open` succeeded and delivered the
  // user record. Set only by OpenApp's `successData` (reset on cold launch and
  // sign-out), so unlike `isLoadingApp === false` it can't be flipped by a
  // cancelled/early-failed bootstrap.
  const [userDataHydrated] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);
  // `useCurrentUserData` returns {} (truthy) while loading / after the Onyx
  // record is wiped on account close; the readiness gate and selectors below
  // expect `undefined` to mean "not loaded yet", so map empty → undefined.
  const currentUserData = useCurrentUserData();
  const userData = isEmptyObject(currentUserData) ? undefined : currentUserData;

  const flowState = useMemo<OnboardingFlowState>(() => {
    const skipOnboarding = CONFIG.SKIP_ONBOARDING;
    const isAuthenticated = !!userID;
    // Defer the decision until THIS session's `app/open` has SUCCEEDED
    // (`USER_DATA_HYDRATED === true`) AND the user's record is present.
    //
    // We deliberately gate on `USER_DATA_HYDRATED` rather than
    // `isLoadingApp === false`: the latter is flipped by OpenApp's `finallyData`,
    // which also runs when the request is cancelled or fails fast, so it can
    // read "bootstrap done" while no record was ever delivered. In that window a
    // stale/persisted `USER_DATA_LIST` skeleton (e.g. left behind when a
    // force-quit skipped the sign-out `cleanupSession`) would be read as "needs
    // onboarding", and the one-way OnboardingGuard would strand a returning user
    // in the flow (the returning-Apple-user bug). `USER_DATA_HYDRATED` is set
    // only by OpenApp's `successData`, which lands together with the real record,
    // so it is true only once the authoritative record is in hand.
    const isReady =
      !isAuthenticated || (userDataHydrated === true && userData !== undefined);

    if (skipOnboarding || !isAuthenticated || !isReady) {
      return {
        isReady,
        shouldFireOnboarding: false,
        currentOnboardingRoute: null,
        lastVisitedPath: undefined,
        skipOnboarding,
      };
    }

    if (hasCompletedOnboarding(userData)) {
      return {
        isReady,
        shouldFireOnboarding: false,
        currentOnboardingRoute: null,
        lastVisitedPath: undefined,
        skipOnboarding,
      };
    }

    const hasAcceptedTerms = hasAcceptedCurrentTerms(userData, config);

    // Terms and username are done, so only the usual drinks step is left. That
    // step isn't stored as the last visited path, because an older build would
    // try to open it. The stored path is the step before, and resuming there
    // would ask for the username again.
    if (
      isFirstRunSetupEnabled &&
      hasAcceptedTerms &&
      userData?.profile?.username_chosen === true
    ) {
      return {
        isReady,
        shouldFireOnboarding: true,
        currentOnboardingRoute: ROUTES.ONBOARDING_USUAL_DRINKS,
        lastVisitedPath: undefined,
        skipOnboarding,
      };
    }

    let currentOnboardingRoute: Route;
    if (!hasAcceptedTerms) {
      currentOnboardingRoute = ROUTES.ONBOARDING_TERMS;
    } else if (userData?.profile?.username_chosen === false) {
      currentOnboardingRoute = ROUTES.ONBOARDING_DISPLAY_NAME;
    } else {
      currentOnboardingRoute = ROUTES.ONBOARDING_TERMS;
    }

    return {
      isReady,
      shouldFireOnboarding: true,
      currentOnboardingRoute,
      lastVisitedPath: getOnboardingLastVisitedPath(userData),
      skipOnboarding,
    };
  }, [userID, userData, config, userDataHydrated, isFirstRunSetupEnabled]);

  return flowState;
}

export default useOnboardingFlow;
export type {OnboardingFlowState};
