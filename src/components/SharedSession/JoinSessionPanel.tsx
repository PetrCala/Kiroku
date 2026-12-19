import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import TextLink from '@components/TextLink';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import type {UseSharedSessionJoinResult} from '@hooks/useSharedSessionJoin';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {JoinErrorKind} from '@userActions/SharedSessionJoin';
import type {TranslationPaths} from '@src/languages/types';
import ROUTES from '@src/ROUTES';
import OwnSessionChoice from './OwnSessionChoice';

const ERROR_MESSAGES: Record<JoinErrorKind, TranslationPaths> = {
  not_found: 'sharedSessionJoin.notFound',
  unable: 'sharedSessionJoin.error.unable',
  conflict: 'sharedSessionJoin.error.conflict',
  // Handled by the confirmation itself; listed for completeness.
  needs_friendship: 'sharedSessionJoin.error.generic',
  rate_limited: 'sharedSessionJoin.error.rateLimited',
  offline: 'common.thisFeatureRequiresInternet',
  unknown: 'sharedSessionJoin.error.generic',
  still_saving: 'sharedSessionJoin.error.stillSaving',
};

type JoinSessionPanelProps = {
  /** The join flow (`useSharedSessionJoin`) */
  flow: UseSharedSessionJoinResult;

  /** The host's name, or `undefined` when the host isn't known */
  hostName: string | undefined;

  /** The button under Join: Cancel, or Decline on an invite */
  secondaryText: string;

  /** What the button under Join does */
  onSecondaryPress: () => void;

  /** Whether the button under Join is busy (a decline on its way) */
  isSecondaryLoading?: boolean;

  /** Test ID of the button under Join */
  secondaryTestID: string;
};

/**
 * What joining a shared session means, and the buttons that do it (RFC §7.3
 * and §7.5):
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
  secondaryText,
  onSecondaryPress,
  isSecondaryLoading = false,
  secondaryTestID,
}: JoinSessionPanelProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {
    ownSessionOffer,
    ownSessionMode,
    setOwnSessionMode,
    shouldConfirmFriendship,
    isJoining,
    errorKind,
    didRefuseMove,
    join,
  } = flow;

  let joinText = translate('sharedSessionJoin.join');
  if (shouldConfirmFriendship) {
    joinText = hostName
      ? translate('sharedSessionJoin.joinAndAdd', {displayName: hostName})
      : translate('sharedSessionJoin.joinAndAddHost');
  }

  let errorMessage: string | undefined;
  if (didRefuseMove) {
    errorMessage = translate('sharedSessionJoin.error.moveRefused');
  } else if (errorKind) {
    errorMessage = translate(ERROR_MESSAGES[errorKind]);
  }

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
      {shouldConfirmFriendship ? (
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
      <Button
        success
        large
        text={joinText}
        onPress={join}
        isLoading={isJoining}
        isDisabled={isOffline}
        style={[styles.w100, styles.mt5]}
        testID="shared-session-join-button"
      />
      <Button
        large
        text={secondaryText}
        onPress={onSecondaryPress}
        isLoading={isSecondaryLoading}
        isDisabled={isJoining}
        style={[styles.w100, styles.mt3]}
        testID={secondaryTestID}
      />
      {isOffline ? (
        <Text
          style={[
            styles.textLabelSupporting,
            styles.textAlignCenter,
            styles.mt2,
          ]}>
          {translate('common.thisFeatureRequiresInternet')}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text
          style={[styles.textAlignCenter, styles.mt3, {color: theme.danger}]}
          testID="shared-session-join-error">
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
}

JoinSessionPanel.displayName = 'JoinSessionPanel';

export default JoinSessionPanel;
