import {useCallback} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import getFeedIntroState from '@components/FeedIntro/getFeedIntroState';
import {useFirebase} from '@context/global/FirebaseContext';
import {getPendingJoinedInvites} from '@libs/JoinedSessionUtils';
import {getLateDrinkOffer} from '@libs/LateDrinks';
import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Preferences,
  SessionOpRejectionList,
  UserDataList,
} from '@src/types/onyx';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import useFeatureFlag from './useFeatureFlag';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';
import useNow from './useNow';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

const hasLateDrinksSelector = (rejections: OnyxEntry<SessionOpRejectionList>) =>
  !!getLateDrinkOffer(rejections);

const isFeedIntroDueSelector = (preferences: OnyxEntry<Preferences>) =>
  getFeedIntroState(true, preferences).isFeedIntroDue;

type NudgeCover = {
  /**
   * Home itself waits for an answer: the feed's one-time screen, an invite to a
   * session or to join one, the drinks that came too late for a shared session
   */
  isHomeAsking: boolean;

  /** Whether all of that has been read. Until then nothing seems to be there */
  isRead: boolean;
};

/**
 * What an ad on Home would come on top of (docs/premium.md, 4.2). The menus and
 * screens that open over Home are in `@libs/Plus/homeLook`.
 */
function useNudgeCover(): NudgeCover {
  const {auth} = useFirebase();
  const uid = auth?.currentUser?.uid;
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  const areSharedSessionsOn = useSharedSessionsEnabled();
  const areJoinedSessionsOn = useJoinedSessionsEnabled();
  const joinedInvitesSelector = useCallback(
    (users: OnyxEntry<UserDataList>) =>
      uid ? users?.[uid]?.joined_invites : undefined,
    [uid],
  );
  const hasInviteSelector = useCallback(
    (users: OnyxEntry<UserDataList>) =>
      !!uid &&
      getPendingSessionInvites(users?.[uid]?.session_invites).length > 0,
    [uid],
  );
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
  const [joinedInvites] = useOnyx(
    ONYXKEYS.USER_DATA_LIST,
    {selector: joinedInvitesSelector, canBeMissing: true},
    [uid],
  );
  // An invite to join goes after a week, also with the app open.
  const now = useNow(areJoinedSessionsOn && !isEmptyObject(joinedInvites));
  const hasJoinedInvite =
    areJoinedSessionsOn &&
    getPendingJoinedInvites(joinedInvites, now).length > 0;
  return {
    isHomeAsking:
      (isFeedEnabled && isFeedIntroDue) ||
      (areSharedSessionsOn && (hasInvite || hasLateDrinks)) ||
      hasJoinedInvite,
    isRead: [lateDrinksMetadata, preferencesMetadata, usersMetadata].every(
      ({status}) => status === 'loaded',
    ),
  };
}

export default useNudgeCover;
export type {NudgeCover};
