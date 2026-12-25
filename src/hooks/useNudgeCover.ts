import {useCallback} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import getFeedIntroState from '@components/FeedIntro/getFeedIntroState';
import {useFirebase} from '@context/global/FirebaseContext';
import {getLateDrinkOffer} from '@libs/LateDrinks';
import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Modal,
  Preferences,
  SessionOpRejectionList,
  UserDataList,
} from '@src/types/onyx';
import useFeatureFlag from './useFeatureFlag';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

// The update notice and every menu are modals, and so is an open screen on the
// right.
const isModalOpenSelector = (modal: OnyxEntry<Modal>) =>
  !!modal?.isVisible || !!modal?.willAlertModalBecomeVisible;

// Without the screens on the right. One that closes still counts as visible at
// the moment Home comes to the front.
const isMenuOpenSelector = (modal: OnyxEntry<Modal>) =>
  !!modal?.willAlertModalBecomeVisible;

const hasLateDrinksSelector = (rejections: OnyxEntry<SessionOpRejectionList>) =>
  !!getLateDrinkOffer(rejections);

const isFeedIntroDueSelector = (preferences: OnyxEntry<Preferences>) =>
  getFeedIntroState(true, preferences).isFeedIntroDue;

type NudgeCover = {
  /** Something is open over Home: a notice, a menu, a sheet, another screen */
  isModalOpen: boolean;

  /** The same without the other screens: one may still be sliding away */
  isMenuOpen: boolean;

  /**
   * Home itself waits for an answer: the feed's one-time screen, an invite, the
   * drinks that came too late for a shared session
   */
  isHomeAsking: boolean;

  /** Whether all of that has been read. Until then nothing seems to be there */
  isRead: boolean;
};

/** What an ad on Home would come on top of (docs/premium.md, 4.2). */
function useNudgeCover(): NudgeCover {
  const {auth} = useFirebase();
  const uid = auth?.currentUser?.uid;
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  const areSharedSessionsOn = useSharedSessionsEnabled();
  const hasInviteSelector = useCallback(
    (users: OnyxEntry<UserDataList>) =>
      !!uid &&
      getPendingSessionInvites(users?.[uid]?.session_invites).length > 0,
    [uid],
  );
  const [isModalOpen = false, modalMetadata] = useOnyx(ONYXKEYS.MODAL, {
    selector: isModalOpenSelector,
    canBeMissing: true,
  });
  const [isMenuOpen = false] = useOnyx(ONYXKEYS.MODAL, {
    selector: isMenuOpenSelector,
    canBeMissing: true,
  });
  const [hasLateDrinks = false, lateDrinksMetadata] = useOnyx(
    ONYXKEYS.SESSION_OP_REJECTIONS,
    {
      selector: hasLateDrinksSelector,
      canBeMissing: true,
    },
  );
  const [isFeedIntroDue = false, preferencesMetadata] = useOnyx(
    ONYXKEYS.PREFERENCES,
    {
      selector: isFeedIntroDueSelector,
      canBeMissing: true,
    },
  );
  const [hasInvite = false, usersMetadata] = useOnyx(
    ONYXKEYS.USER_DATA_LIST,
    {selector: hasInviteSelector, canBeMissing: true},
    [uid],
  );
  return {
    isModalOpen,
    isMenuOpen,
    isHomeAsking:
      (isFeedEnabled && isFeedIntroDue) ||
      (areSharedSessionsOn && (hasInvite || hasLateDrinks)),
    isRead: [
      modalMetadata,
      lateDrinksMetadata,
      preferencesMetadata,
      usersMetadata,
    ].every(({status}) => status === 'loaded'),
  };
}

export default useNudgeCover;
export type {NudgeCover};
