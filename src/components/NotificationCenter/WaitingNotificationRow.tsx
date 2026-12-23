import React from 'react';
import {StyleSheet, View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import {PressableWithFeedback} from '@components/Pressable';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {Profile} from '@src/types/onyx';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import NotificationRowContent from './NotificationRowContent';

const DECLINE_ICON_SIZE = 12;

const localStyles = StyleSheet.create({
  declineButton: {
    width: variables.componentSizeSmall,
    height: variables.componentSizeSmall,
    borderRadius: variables.componentSizeSmall / 2,
  },
});

type WaitingNotificationRowProps = {
  notification: WaitingNotification;

  /** Who is asking. Without a profile the row says "Someone", and still works. */
  profile: Profile | undefined;
};

/**
 * A row that waits for an answer: who is asking and for what, then a quiet
 * decline and a yellow yes, the pair from Home's invite card. The text and the
 * two buttons are three separate things to a screen reader.
 */
function WaitingNotificationRow({
  notification,
  profile,
}: WaitingNotificationRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {
    key,
    text,
    route,
    accept,
    decline,
    needsNetwork,
    pendingAction,
    errors,
    onDismissErrors,
  } = notification;

  const name = profile
    ? profile.display_name
    : translate('sharedSessionInvites.homeCard.someone');
  // Answered already, and the server hasn't said yet. After a refusal the row
  // is there to be answered again.
  const isAnswering = !!pendingAction && isEmptyObject(errors);
  const isDisabled = isAnswering || (!!needsNetwork && isOffline);

  return (
    <OfflineWithFeedback
      pendingAction={pendingAction}
      errors={errors}
      onClose={onDismissErrors}
      errorRowStyles={styles.ph4}>
      <View
        style={[styles.flexRow, styles.alignItemsCenter, styles.pr4]}
        testID={`notification-waiting-${key}`}>
        <PressableWithFeedback
          accessibilityLabel={[name, text].join(', ')}
          accessibilityRole={CONST.ROLE.BUTTON}
          disabled={!route}
          onPress={() => {
            if (!route) {
              return;
            }
            Navigation.navigate(route);
          }}
          wrapperStyle={styles.flex1}
          style={styles.flexRow}
          testID={`notification-open-${key}`}>
          <NotificationRowContent
            photoUrl={profile?.photo_url}
            name={name}
            text={text}
          />
        </PressableWithFeedback>
        <PressableWithFeedback
          accessibilityLabel={decline.accessibilityLabel}
          accessibilityRole={CONST.ROLE.BUTTON}
          disabled={isDisabled}
          onPress={decline.onPress}
          // The round button is smaller than a finger; pad its touch area to 44.
          shouldUseAutoHitSlop
          testID={`notification-decline-${key}`}
          style={[
            localStyles.declineButton,
            styles.alignItemsCenter,
            styles.justifyContentCenter,
            styles.ml2,
            {backgroundColor: theme.buttonDefaultBG},
            isDisabled && styles.opacitySemiTransparent,
          ]}>
          <Icon
            src={KirokuIcons.Close}
            width={DECLINE_ICON_SIZE}
            height={DECLINE_ICON_SIZE}
            fill={theme.icon}
          />
        </PressableWithFeedback>
        {/* `Button` gives its `style` to two views, so a margin counts twice. */}
        <View style={styles.ml2}>
          <Button
            success
            small
            text={accept.text}
            accessibilityLabel={accept.accessibilityLabel}
            isDisabled={isDisabled}
            onPress={accept.onPress}
            shouldUseAutoHitSlop
            testID={`notification-accept-${key}`}
          />
        </View>
      </View>
    </OfflineWithFeedback>
  );
}

WaitingNotificationRow.displayName = 'WaitingNotificationRow';

export default WaitingNotificationRow;
