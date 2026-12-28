import {useOnyx} from 'react-native-onyx';
import {useConfig} from '@context/global/ConfigContext';
import {useFirebase} from '@context/global/FirebaseContext';
import {
  hasAcceptedCurrentTerms,
  hasCompletedOnboarding,
} from '@libs/OnboardingSelectors';
import ONYXKEYS from '@src/ONYXKEYS';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import useCurrentUserData from './useCurrentUserData';

type TermsReConsent = {
  /** Whether enough is loaded to tell */
  isReady: boolean;

  /** They have been through onboarding, and the terms have changed since */
  shouldPrompt: boolean;
};

/**
 * Whether the user has to accept the terms again (`TermsReConsentGuard`), for
 * that prompt and for what must not come up over it.
 */
function useTermsReConsent(): TermsReConsent {
  const {auth} = useFirebase();
  const {config} = useConfig();
  // `useCurrentUserData` returns {} (truthy) while loading; the selectors below
  // expect `undefined` to mean "not loaded yet", so map empty → undefined.
  const currentUserData = useCurrentUserData();
  const userData = isEmptyObject(currentUserData) ? undefined : currentUserData;
  const [isLoadingApp] = useOnyx(ONYXKEYS.IS_LOADING_APP);

  // Defer until the OpenApp bootstrap completes and the record is present.
  // `USER_DATA_LIST` hydrates incrementally, so a partial record (e.g. a
  // profile-only batch merge that lacks `agreed_to_terms_at`) would otherwise
  // flash the prompt at a returning user before their real terms-acceptance
  // has loaded.
  const isReady =
    !!auth?.currentUser && isLoadingApp === false && userData !== undefined;

  return {
    isReady,
    shouldPrompt:
      isReady &&
      hasCompletedOnboarding(userData) &&
      !hasAcceptedCurrentTerms(userData, config),
  };
}

export default useTermsReConsent;
