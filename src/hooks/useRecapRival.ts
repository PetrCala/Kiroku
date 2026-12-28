import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import getFeedIntroState from '@components/FeedIntro/getFeedIntroState';
import {isPendingInviteFresh} from '@libs/FriendInviteUtils';
import type {RecapChanceEnd} from '@libs/RecapOpening';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Modal,
  PendingFriendInvite,
  PushNotificationPrompt,
} from '@src/types/onyx';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useFeatureFlag from './useFeatureFlag';
import useHasReadOnyx from './useHasReadOnyx';
import useOnboardingFlow from './useOnboardingFlow';
import useTermsReConsent from './useTermsReConsent';

type RecapRival = {
  /** What else wants the screen, if anything does */
  rival: RecapChanceEnd | undefined;

  /** Whether all of that has been read. Until then nothing seems to be there */
  isRead: boolean;
};

const RIVAL_KEYS = [
  ONYXKEYS.MODAL,
  ONYXKEYS.APP_LOADING_TEXT,
  ONYXKEYS.PENDING_FRIEND_INVITE,
  ONYXKEYS.PUSH_NOTIFICATION_PROMPT,
];

const isInviteFreshSelector = (invite: OnyxEntry<PendingFriendInvite>) =>
  isPendingInviteFresh(invite);

const isPromptDueSelector = (prompt: OnyxEntry<PushNotificationPrompt>) =>
  !!prompt?.shouldShow && !prompt.hasBeenShown;

const isModalComingSelector = (modal: OnyxEntry<Modal>) =>
  !!modal?.willAlertModalBecomeVisible;

const isModalVisibleSelector = (modal: OnyxEntry<Modal>) => !!modal?.isVisible;

/**
 * What the morning recap gives way to (docs/morning-recap.md, 2).
 *
 * The notices that `Kiroku` puts next to the screens (update, maintenance,
 * verify email, account suspended) are all our own `Modal`, which reports itself
 * in `ONYXKEYS.MODAL` on every platform. That record can miss one that's still
 * up: a screen that closes under it says there's none any more. So whoever opens
 * the recap also asks `Modal.areAllModalsHidden`, which counts them.
 *
 * @param isOverHome - Whether Home is in front. The live session's screen is in
 *   the right panel, which counts as a visible modal itself
 */
function useRecapRival(isOverHome: boolean): RecapRival {
  const {isReady: isOnboardingReady, shouldFireOnboarding} =
    useOnboardingFlow();
  const {isReady: areTermsReady, shouldPrompt: shouldAskForTerms} =
    useTermsReConsent();
  const preferences = useCurrentUserPreferences();
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  const [isModalComing] = useOnyx(ONYXKEYS.MODAL, {
    selector: isModalComingSelector,
    canBeMissing: true,
  });
  const [isModalVisible] = useOnyx(ONYXKEYS.MODAL, {
    selector: isModalVisibleSelector,
    canBeMissing: true,
  });
  const [loadingText] = useOnyx(ONYXKEYS.APP_LOADING_TEXT, {
    canBeMissing: true,
  });
  const [isInviteWaiting] = useOnyx(ONYXKEYS.PENDING_FRIEND_INVITE, {
    selector: isInviteFreshSelector,
    canBeMissing: true,
  });
  const [isPromptDue] = useOnyx(ONYXKEYS.PUSH_NOTIFICATION_PROMPT, {
    selector: isPromptDueSelector,
    canBeMissing: true,
  });
  const areKeysRead = useHasReadOnyx(RIVAL_KEYS);

  const getRival = (): RecapChanceEnd | undefined => {
    if (isModalComing || (isOverHome && isModalVisible)) {
      return 'modal';
    }
    if (loadingText) {
      return 'loading';
    }
    if (shouldFireOnboarding) {
      return 'onboarding';
    }
    if (shouldAskForTerms) {
      return 'terms';
    }
    if (isInviteWaiting) {
      return 'invite';
    }
    if (isPromptDue) {
      return 'prompt';
    }
    // Home shows it in a modal of React Native's own, which reports nothing.
    if (getFeedIntroState(isFeedEnabled, preferences).isFeedIntroDue) {
      return 'feedIntro';
    }
    return undefined;
  };

  return {
    rival: getRival(),
    isRead: isOnboardingReady && areTermsReady && !!preferences && areKeysRead,
  };
}

export default useRecapRival;
export type {RecapRival};
