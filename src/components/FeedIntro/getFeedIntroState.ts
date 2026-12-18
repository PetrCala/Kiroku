import type {Preferences} from '@src/types/onyx';

type FeedIntroState = {
  /** Whether Home shows the feed */
  isFeedShown: boolean;

  /** Whether the one-time screen is still to come */
  isFeedIntroDue: boolean;
};

/**
 * Where Home stands with the feed and its one-time screen
 * (docs/session-feed.md, 4.4 and 8.10). The screen comes before the feed: a
 * user who hasn't been past it sees Home as it was, with the screen over it,
 * and the feed appears as it goes.
 *
 * Until the preferences have loaded, the feed's place is kept and the screen
 * waits. Nearly everyone has seen it by then, so Home doesn't swap its whole
 * layout on every start for the sake of the few who haven't.
 */
function getFeedIntroState(
  isFeedEnabled: boolean,
  preferences: Pick<Preferences, 'feed_intro_seen_at'> | undefined,
): FeedIntroState {
  if (!isFeedEnabled) {
    return {isFeedShown: false, isFeedIntroDue: false};
  }
  if (!preferences) {
    return {isFeedShown: true, isFeedIntroDue: false};
  }
  const hasSeenIntro = !!preferences.feed_intro_seen_at;
  return {isFeedShown: hasSeenIntro, isFeedIntroDue: !hasSeenIntro};
}

export default getFeedIntroState;
export type {FeedIntroState};
