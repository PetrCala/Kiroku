import React, {useState} from 'react';
import {View} from 'react-native';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import type {Preferences, Profile, SessionVisibility} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import getFeedIntroSamples from './getFeedIntroSamples';

type FeedIntroPreviewProps = {
  /** The signed-in user */
  userID: UserID;

  /** Their profile, for their own card */
  profile: Profile | undefined;

  /** Their preferences: both cards are drawn in the user's own units and colours */
  preferences: Preferences | undefined;

  /** The answer chosen on the screen, which the user's own card shows */
  visibility: SessionVisibility;
};

// The cards are decoration and can't be opened.
const noop = () => {};

/**
 * The top of the one-time screen (docs/session-feed.md, 8.10): a strip of
 * Home with two real feed cards at 60%, a friend's and the user's own. The
 * sheet they sit on runs past the bottom edge, as if the feed went on.
 *
 * Screen readers skip it; the text below says the same.
 */
function FeedIntroPreview({
  userID,
  profile,
  preferences,
  visibility,
}: FeedIntroPreviewProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [now] = useState(() => Date.now());
  const today = useToday();
  const [friendItem, ownItem] = getFeedIntroSamples({
    userID,
    today,
    caption: translate('feedIntro.sample.caption'),
    visibility,
  });
  const friendProfile: Profile = {
    display_name: translate('feedIntro.sample.friendName'),
    photo_url: '',
  };

  return (
    <View
      style={styles.feedIntroPreview}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="feed-intro-preview">
      <View style={styles.feedIntroPreviewSheet}>
        <SessionFeedCard
          item={friendItem}
          profile={friendProfile}
          preferences={preferences}
          now={now}
          onOpen={noop}
          onOpenMenu={noop}
        />
        <SessionFeedCard
          item={ownItem}
          profile={profile}
          preferences={preferences}
          now={now}
          onOpen={noop}
          onOpenMenu={noop}
        />
      </View>
    </View>
  );
}

FeedIntroPreview.displayName = 'FeedIntroPreview';

export default FeedIntroPreview;
