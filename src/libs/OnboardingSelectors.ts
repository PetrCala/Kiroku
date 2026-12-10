import type {Config, UserData} from '@src/types/onyx';

/**
 * Returns whether the user has completed the onboarding flow.
 *
 * Treats an absent/undefined `onboarding` node as **completed**, so a returning
 * user is never re-prompted while their record lacks the stamp — whether
 * because the account predates the `completed_at` field (legacy) or because the
 * record is still hydrating from `app/open` (`USER_DATA_LIST` is assembled
 * incrementally, so a not-yet-loaded node looks the same as a missing one).
 *
 * The single "still onboarding" signal is an account explicitly pending the
 * username step (`username_chosen === false`, written at signup). That check is
 * robust to partial hydration: a not-yet-loaded `username_chosen` is
 * `undefined`, never `false`, so a partial record never reads as "needs
 * onboarding". A node that is present but carries no `completed_at` (e.g. only
 * `last_visited_path`) is an in-progress flow → `false`.
 */
function hasCompletedOnboarding(userData: UserData | undefined): boolean {
  if (!userData) {
    return false;
  }
  if (userData.profile?.username_chosen === false) {
    return false;
  }
  const onboarding = userData.onboarding as
    | UserData['onboarding']
    | []
    | undefined;
  if (!onboarding || Array.isArray(onboarding)) {
    return true;
  }
  return onboarding.completed_at !== undefined;
}

/**
 * Returns whether the user's Terms & Conditions acceptance is current with the
 * server-published terms.
 *
 * The "current terms" signal is the server value `config.terms_last_updated`
 * (a timestamp), not a build-time constant — so re-consent fires when the terms
 * actually change, regardless of the installed app version. The user re-accepts
 * by writing a fresh `agreed_to_terms_at`, so acceptance is current whenever
 * they accepted at or after the terms were last published.
 *
 * A user who has never accepted (`agreed_to_terms_at === undefined`) always
 * returns `false` so the onboarding terms step still shows, independent of
 * whether `config` has loaded. Fail-open (`true`) only applies once they have
 * accepted at least once and no server signal is available, so a missing or
 * not-yet-loaded `config` never locks an existing user behind the re-consent
 * modal.
 */
function hasAcceptedCurrentTerms(
  userData: UserData | undefined,
  config: Config | undefined,
): boolean {
  const acceptedAt = userData?.agreed_to_terms_at;
  if (acceptedAt === undefined) {
    return false;
  }
  const publishedAt = config?.terms_last_updated;
  if (!publishedAt) {
    return true;
  }
  return acceptedAt >= publishedAt;
}

/**
 * Returns the last onboarding path the user visited, used to resume their
 * progress when the flow re-fires.
 */
function getOnboardingLastVisitedPath(
  userData: UserData | undefined,
): string | undefined {
  const onboarding = userData?.onboarding as
    | UserData['onboarding']
    | []
    | undefined;
  if (!onboarding || Array.isArray(onboarding)) {
    return undefined;
  }
  return onboarding.last_visited_path;
}

export {
  hasCompletedOnboarding,
  hasAcceptedCurrentTerms,
  getOnboardingLastVisitedPath,
};
