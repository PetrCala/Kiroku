import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import TextLink from '@components/TextLink';
import useLocalize from '@hooks/useLocalize';
import type {UseSharedSessionJoinResult} from '@hooks/useSharedSessionJoin';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import OwnSessionChoice from './OwnSessionChoice';

type JoinSessionPanelProps = {
  /** The join flow (`useSharedSessionJoin`) */
  flow: UseSharedSessionJoinResult;

  /** The host's name, or `undefined` when the host isn't known */
  hostName: string | undefined;

  /**
   * Whether the host's name is still loading. The friendship line waits for it
   * rather than changing its words under the reader.
   */
  isHostNamePending?: boolean;
};

/**
 * What joining a shared session means (RFC §7.3 and §7.5). The buttons that
 * act on it are `JoinSessionActions`, at the bottom of the screen.
 *
 * - When joining makes the user friends with the host, it says so first and
 *   links to the privacy settings, before anything happens. Otherwise only
 *   the line that everyone in the session sees their drinks.
 * - With a live session of their own, what happens to it: move its drinks in
 *   (the first answer) or keep it separate. One that can only stay separate
 *   gets one line saying why.
 */
function JoinSessionPanel({
  flow,
  hostName,
  isHostNamePending = false,
}: JoinSessionPanelProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {
    ownSessionOffer,
    ownSessionMode,
    setOwnSessionMode,
    shouldConfirmFriendship,
    isJoining,
  } = flow;

  const renderOwnSession = () => {
    if (!ownSessionOffer || ownSessionOffer.type === 'move') {
      return null;
    }
    return (
      <View style={[styles.w100, styles.mt5]}>
        <Text
          style={[styles.textLabelSupporting, styles.textStrong, styles.mb2]}>
          {translate('sharedSessionJoin.ownSession.label')}
        </Text>
        {ownSessionOffer.type === 'choose' ? (
          <OwnSessionChoice
            drinkCount={ownSessionOffer.drinkCount}
            value={ownSessionMode}
            onChange={setOwnSessionMode}
            isDisabled={isJoining}
          />
        ) : (
          <Text
            style={styles.mutedTextLabel}
            testID="shared-session-own-session-keep-only">
            {translate(
              ownSessionOffer.keepReason === 'photos'
                ? 'sharedSessionJoin.ownSession.keepPhotos'
                : 'sharedSessionJoin.ownSession.keepLegacy',
            )}
          </Text>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.w100, styles.alignItemsCenter]}>
      {shouldConfirmFriendship && !isHostNamePending ? (
        <Text
          style={[styles.textNormal, styles.textAlignCenter, styles.mb3]}
          testID="shared-session-join-friendship">
          {hostName
            ? translate('sharedSessionJoin.becomeFriends', {
                displayName: hostName,
              })
            : translate('sharedSessionJoin.becomeFriendsWithHost')}
        </Text>
      ) : null}
      <Text
        style={[styles.textNormal, styles.textAlignCenter]}
        testID="shared-session-join-visibility">
        {translate('sharedSessionJoin.everyoneSeesDrinks')}
      </Text>
      {shouldConfirmFriendship ? (
        <TextLink
          style={[styles.textLabelSupporting, styles.mt2]}
          onPress={() => Navigation.navigate(ROUTES.SETTINGS_PRIVACY)}
          testID="shared-session-join-privacy-link">
          {translate('sharedSessionJoin.privacySettings')}
        </TextLink>
      ) : null}
      {renderOwnSession()}
    </View>
  );
}

JoinSessionPanel.displayName = 'JoinSessionPanel';

export default JoinSessionPanel;
