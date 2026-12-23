import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {NearbyMatch} from '@src/types/onyx';

type Translate = LocaleContextProps['translate'];

/** "Kuba might be nearby", or "Tomas would like to join" once he has asked. */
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

export {getNearbyLine, getNearbyTitle};
