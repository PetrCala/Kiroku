import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import type {GroupID} from '@src/types/onyx';

type GroupMonthOfferProps = {
  groupID: GroupID;
  isOffline: boolean;

  /** Called once the user has put the offer away, which is kept here */
  onNotNow: () => void;
};

/**
 * Asks before anything is compared (docs/groups.md, 6.3). Saying yes shares
 * something, so the card says what and with whom, the button does nothing else,
 * and it isn't yellow: nobody is pushed into it. "Not now" puts it away for this
 * group, on this device.
 */
function GroupMonthOffer({groupID, isOffline, onNotNow}: GroupMonthOfferProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [isSending, setIsSending] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  // The group comes back with the answer, and this card goes away with it.
  const accept = () => {
    setErrorKind(undefined);
    setIsSending(true);
    GroupActions.setGroupCompare(groupID, true)
      .catch((error: unknown) =>
        setErrorKind(GroupActions.getGroupErrorKind(error)),
      )
      .finally(() => setIsSending(false));
  };

  const putAway = () => {
    GroupActions.foldGroupMonthOffer(groupID);
    onNotNow();
  };

  return (
    <View style={[styles.groupCard, styles.gap2]} testID="group-month-offer">
      <Text accessibilityRole="header" style={styles.headerText}>
        {translate('groups.month.offer.title')}
      </Text>
      <Text style={styles.textLabel}>
        {translate('groups.month.offer.text')}
      </Text>
      <Text style={styles.mutedTextLabel}>
        {translate('groups.month.offer.terms')}
      </Text>
      {!!errorKind && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.textLabel, styles.textDanger]}
          testID="group-month-offer-error">
          {translate(
            getGroupErrorTextPath(errorKind, 'groups.month.couldNotStart'),
          )}
        </Text>
      )}
      <View style={[styles.flexRow, styles.gap2, styles.mt1]}>
        <Button
          medium
          text={translate('groups.month.offer.accept')}
          onPress={accept}
          isLoading={isSending}
          isDisabled={isOffline}
          style={styles.flex1}
          innerStyles={styles.groupCardButton}
          testID="group-month-accept"
        />
        <Button
          medium
          text={translate('groups.month.offer.notNow')}
          onPress={putAway}
          isDisabled={isSending}
          innerStyles={[styles.groupCardButton, styles.bgTransparent]}
          testID="group-month-not-now"
        />
      </View>
    </View>
  );
}

GroupMonthOffer.displayName = 'GroupMonthOffer';

export default GroupMonthOffer;
