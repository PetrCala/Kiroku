import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {NearbyMatch} from '@src/types/onyx';

type Translate = LocaleContextProps['translate'];

/** "Kuba might be nearby", or "Tomas would like to join" after they asked. */
function getNearbyTitle(
  match: Pick<NearbyMatch, 'asked_by_friend'>,
  displayName: string | undefined,
  translate: Translate,
): string {
  if (match.asked_by_friend) {
    return displayName
      ? translate('nearbyFriends.match.askedTitle', {displayName})
      : translate('nearbyFriends.match.askedTitleGeneric');
  }
  return displayName
    ? translate('nearbyFriends.match.title', {displayName})
    : translate('nearbyFriends.match.titleGeneric');
}

/** What the match offers, as the second line of its card. */
function getNearbyLine(
  match: Pick<NearbyMatch, 'action' | 'asked_by_friend' | 'ended'>,
  isOwnSessionShared: boolean,
  translate: Translate,
): string {
  if (match.ended) {
    return translate('nearbyFriends.match.ended');
  }
  if (match.asked_by_friend) {
    return translate('nearbyFriends.match.letIn');
  }
  if (match.action === CONST.NEARBY.MATCH_ACTION.ASK) {
    return translate('nearbyFriends.match.askToJoin');
  }
  return translate(
    isOwnSessionShared
      ? 'nearbyFriends.match.inviteToShared'
      : 'nearbyFriends.match.startShared',
  );
}

/**
 * The yellow button, which opens the friend's screen. Somebody who wants to be
 * let in isn't joined, and neither is a session that is over.
 */
function getNearbyAcceptText(
  match: Pick<NearbyMatch, 'asked_by_friend' | 'ended'>,
  translate: Translate,
): string {
  return translate(
    match.ended || match.asked_by_friend
      ? 'nearbyFriends.match.open'
      : 'nearbyFriends.match.join',
  );
}

/** The line under the friend's name in the list behind the bell. */
function getNearbyListText(
  match: Pick<NearbyMatch, 'asked_by_friend' | 'ended'>,
  translate: Translate,
): string {
  if (match.ended) {
    return translate('nearbyFriends.match.ended');
  }
  return translate(
    match.asked_by_friend
      ? 'nearbyFriends.match.listTextAsked'
      : 'nearbyFriends.match.listText',
  );
}

export {getNearbyAcceptText, getNearbyLine, getNearbyListText, getNearbyTitle};
