import React, {useCallback} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import ErrorMessageRow from '@components/ErrorMessageRow';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import Text from '@components/Text';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import * as Privacy from '@userActions/Privacy';
import * as Report from '@userActions/Report';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PrivacyMetadata} from '@src/types/onyx';

type FriendPrivacyStatusProps = {
  /** The person whose profile this is shown on */
  friendId: string;

  /**
   * Whether they are a friend now. Only then does it say that the data is
   * hidden from them, as only then the Manage menu can show it to them again.
   */
  isFriend: boolean;
};

/**
 * What the signed-in user has done about this person that the profile would not
 * otherwise show: their drinking data is hidden from them (or about to be, or
 * about to be shown again), or a change or a report the server refused.
 */
function FriendPrivacyStatus({friendId, isFriend}: FriendPrivacyStatusProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const dataVisibility = useCurrentUserDataVisibility();
  const hideSelector = useCallback(
    (data: OnyxEntry<PrivacyMetadata>) => data?.hiddenFrom?.[friendId],
    [friendId],
  );
  const [hideState] = useOnyx(ONYXKEYS.PRIVACY_METADATA, {
    selector: hideSelector,
  });
  const reportSelector = useCallback(
    (data: OnyxEntry<PrivacyMetadata>) => data?.reports?.[friendId],
    [friendId],
  );
  const [reportState] = useOnyx(ONYXKEYS.PRIVACY_METADATA, {
    selector: reportSelector,
  });

  const isHidden = dataVisibility?.hidden_from?.[friendId] === true;
  const isWaitingForConnection = isOffline && !!hideState?.pendingAction;

  let message: string | undefined;
  if (isWaitingForConnection) {
    message = translate(
      isHidden
        ? 'profileScreen.hideFromFriendPending'
        : 'profileScreen.showToFriendPending',
    );
  } else if (isHidden && !hideState?.pendingAction) {
    // Only once the server has accepted it.
    message = translate('profileScreen.hiddenFromFriend');
  }

  return (
    <View style={styles.ph2}>
      <OfflineWithFeedback
        pendingAction={hideState?.pendingAction}
        errors={hideState?.errors}
        onClose={() => Privacy.clearFriendHiddenError(friendId)}>
        {isFriend && message ? (
          <View style={[styles.flexRow, styles.alignItemsCenter, styles.mt2]}>
            <Icon
              src={KirokuIcons.EyeDisabled}
              fill={StyleUtils.getIconFillColor()}
              small
            />
            <Text
              style={[styles.textMicroSupporting, styles.ml2, styles.flex1]}>
              {message}
            </Text>
          </View>
        ) : null}
      </OfflineWithFeedback>
      <ErrorMessageRow
        errors={reportState?.errors}
        errorRowStyles={styles.mt2}
        onClose={() => Report.clearReportError(friendId)}
      />
    </View>
  );
}

FriendPrivacyStatus.displayName = 'FriendPrivacyStatus';

export default FriendPrivacyStatus;
