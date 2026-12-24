import React, {useState} from 'react';
import type {LayoutChangeEvent} from 'react-native';
import {Modal, View} from 'react-native';
import Button from '@components/Button';
import ScrollView from '@components/ScrollView';
import SessionVisibilityChoice from '@components/SessionVisibilityChoice';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getDefaultSessionVisibility} from '@libs/SessionVisibility';
import * as PreferencesActions from '@userActions/Preferences';
import CONST from '@src/CONST';
import type {Preferences, Profile, SessionVisibility} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import FeedIntroPreview from './FeedIntroPreview';

type FeedIntroProps = {
  /** Whether the screen is up */
  isVisible: boolean;

  /** The signed-in user */
  userID: UserID;

  /** Their profile, for their own card in the preview */
  profile: Profile | undefined;

  /** Their preferences */
  preferences: Preferences | undefined;
};

/** The smallest space under the last line on a phone without a home bar. */
const MIN_BOTTOM_SPACE = 20;

/** How tall the preview is, which is what it takes to show it. */
const PREVIEW_HEIGHT = 238;

// There is no way past the screen but Continue, which keeps "Friends" if the
// user does nothing else. Android's back button leaves it up.
const noop = () => {};

/**
 * The one-time screen before the Home feed first shows (docs/session-feed.md,
 * 4.4 and 8.10). It says what friends will see and asks who sees the user's
 * new sessions, with "Friends" chosen at first. Continue stores the answer and
 * when it was given, per account, so it's never shown again on any device.
 *
 * Sessions the user already has keep their visibility: the answer is only the
 * default for new ones (`withSchemaV2Meta`, and the server for older apps).
 *
 * On a screen too short for all of it the preview goes first, and what's left
 * scrolls above the button.
 */
function FeedIntro({isVisible, userID, profile, preferences}: FeedIntroProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  // On a desktop browser this is the width of the app's frame, not the window.
  const {windowWidth: appWidth} = useWindowDimensions();
  // "Friends" at first, unless the user already chose otherwise.
  const [chosenVisibility, setChosenVisibility] =
    useState<SessionVisibility | null>(null);
  const visibility =
    chosenVisibility ?? getDefaultSessionVisibility(preferences);
  const [scrollHeight, setScrollHeight] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(0);
  const isPreviewShown =
    scrollHeight === 0 || scrollHeight - bodyHeight >= PREVIEW_HEIGHT;

  const onContinue = () => {
    PreferencesActions.updatePreferences(
      {
        default_session_visibility: visibility,
        feed_intro_seen_at: Date.now(),
      },
      // Going on with what was already chosen changes nothing for them.
      {isUserChange: visibility !== getDefaultSessionVisibility(preferences)},
    );
  };

  const question = translate('sessionVisibilityChoice.question');

  return (
    <Modal
      visible={isVisible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down']}
      onRequestClose={noop}
      testID="feed-intro">
      <View
        style={[
          styles.feedIntroScreen,
          StyleUtils.getMaximumWidth(appWidth),
          StyleUtils.getPaddingTop(insets.top),
        ]}>
        <ScrollView
          style={styles.flex1}
          testID="feed-intro-scroll"
          onLayout={(event: LayoutChangeEvent) =>
            setScrollHeight(event.nativeEvent.layout.height)
          }>
          {isPreviewShown ? (
            <FeedIntroPreview
              userID={userID}
              profile={profile}
              preferences={preferences}
              visibility={visibility}
            />
          ) : null}
          <View
            style={[styles.ph5, styles.pt5, styles.pb2]}
            testID="feed-intro-body"
            onLayout={(event: LayoutChangeEvent) =>
              setBodyHeight(event.nativeEvent.layout.height)
            }>
            <Text role={CONST.ROLE.HEADING} style={styles.textHeadlineH1}>
              {translate('feedIntro.title')}
            </Text>
            <Text style={[styles.feedIntroText, styles.mt2]}>
              {translate('feedIntro.text')}
            </Text>
            <Text
              style={[
                styles.sessionVisibilityChoiceTitle,
                styles.mt5,
                styles.mb2,
              ]}>
              {question}
            </Text>
            <SessionVisibilityChoice
              value={visibility}
              onChange={setChosenVisibility}
              accessibilityLabel={question}
            />
          </View>
        </ScrollView>
        <View
          style={[
            styles.ph5,
            styles.pt4,
            styles.gap3,
            StyleUtils.getPaddingBottom(
              Math.max(insets.bottom, MIN_BOTTOM_SPACE),
            ),
          ]}>
          <Text style={styles.mutedTextLabel}>
            {translate('feedIntro.footer')}
          </Text>
          <Button
            large
            success
            pressOnEnter
            text={translate('common.continue')}
            onPress={onContinue}
            testID="feed-intro-continue"
          />
        </View>
      </View>
    </Modal>
  );
}

FeedIntro.displayName = 'FeedIntro';

export default FeedIntro;
export type {FeedIntroProps};
