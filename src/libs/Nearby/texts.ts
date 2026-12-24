import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {NearbyMatch} from '@src/types/onyx';

type Translate = LocaleContextProps['translate'];

/**
 * "Kuba might be nearby", or "Tomas would like to join" after they asked. Once
 * their session is over there is nobody left to let in, so it no longer says
 * that they'd like to.
 */
function getNearbyTitle(
  match: Pick<NearbyMatch, 'asked_by_friend' | 'ended'>,
  displayName: string | undefined,
  translate: Translate,
): string {
  if (match.asked_by_friend && !match.ended) {
    return displayName
      ? translate('nearbyFriends.match.askedTitle', {displayName})
      : translate('nearbyFriends.match.askedTitleGeneric');
  }
  return displayName
    ? translate('nearbyFriends.match.title', {displayName})
    : translate('nearbyFriends.match.titleGeneric');
}

/**
 * The first line where there is a second one below it: a card or the banner.
 * Somebody who asked is just their name there, because a long name would cut
 * off what they want, and the second line says it. Once their session is over,
 * that is what the second line says instead.
 */
function getNearbyHeading(
  match: Pick<NearbyMatch, 'asked_by_friend' | 'ended'>,
  displayName: string | undefined,
  translate: Translate,
): string {
  return match.asked_by_friend && !match.ended
    ? (displayName ?? translate('nearbyFriends.match.someone'))
    : getNearbyTitle(match, displayName, translate);
}

/** What the match offers, or what the friend wants, as the second line. */
function getNearbyLine(
  match: Pick<NearbyMatch, 'action' | 'asked_by_friend' | 'ended'>,
  isOwnSessionShared: boolean,
  translate: Translate,
): string {
  if (match.ended) {
    return translate('nearbyFriends.match.ended');
  }
  if (match.asked_by_friend) {
    return translate('nearbyFriends.match.wantsToJoin');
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

/** The whole match in words, for screen readers. */
function getNearbySummary(
  match: Pick<NearbyMatch, 'action' | 'asked_by_friend' | 'ended'>,
  displayName: string | undefined,
  isOwnSessionShared: boolean,
  translate: Translate,
): string {
  const title = getNearbyTitle(match, displayName, translate);
  if (match.asked_by_friend && !match.ended) {
    // The title says it all.
    return title;
  }
  return `${title}. ${getNearbyLine(match, isOwnSessionShared, translate)}`;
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

/**
 * The button that puts the match away. "Not now" answers an offer, and once the
 * friend's session is over there is none left to answer.
 */
function getNearbyDeclineText(
  match: Pick<NearbyMatch, 'ended'>,
  translate: Translate,
): string {
  return translate(
    match.ended ? 'nearbyFriends.match.dismiss' : 'nearbyFriends.match.notNow',
  );
}

/**
 * The line under the friend's name in the list behind the bell. The name says
 * nothing about nearby, so this does, also once their session is over.
 */
function getNearbyListText(
  match: Pick<NearbyMatch, 'asked_by_friend' | 'ended'>,
  translate: Translate,
): string {
  if (match.ended) {
    return `${translate('nearbyFriends.match.listText')}. ${translate('nearbyFriends.match.ended')}`;
  }
  return translate(
    match.asked_by_friend
      ? 'nearbyFriends.match.listTextAsked'
      : 'nearbyFriends.match.listText',
  );
}

export {
  getNearbyAcceptText,
  getNearbyDeclineText,
  getNearbyHeading,
  getNearbyLine,
  getNearbyListText,
  getNearbySummary,
  getNearbyTitle,
};
