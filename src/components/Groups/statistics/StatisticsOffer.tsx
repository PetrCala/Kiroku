import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import GroupQuietLink from '@components/Groups/GroupQuietLink';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import Navigation from '@libs/Navigation/Navigation';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';

type StatisticsOfferProps = {
  groupID: GroupID;
  isOffline: boolean;

  /** Called once the user has put the offer away, which is kept here */
  onNotNow: () => void;
};

/**
 * Asks before any figure is shown (docs/group-statistics.md, 6.1). It takes the
 * place of `GroupMonthOffer` and works like it: the button does nothing but say
 * yes, it isn't yellow, and "Not now" puts the card away for this group, on this
 * device.
 *
 * The line under the buttons agrees to nothing. It opens the screen where that
 * choice stands next to the others, each with what it shows.
 */
function StatisticsOffer({groupID, isOffline, onNotNow}: StatisticsOfferProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [isSending, setIsSending] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  // The group comes back with the answer, and this card goes away with it.
  const accept = () => {
    setErrorKind(undefined);
    setIsSending(true);
    GroupActions.setGroupCompare(groupID, 'amounts')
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
    <View
      style={[styles.groupCard, styles.gap2, styles.pb1]}
      testID="group-statistics-offer">
      <Text accessibilityRole="header" style={styles.headerText}>
        {translate('groups.statistics.offer.title')}
      </Text>
      <Text style={styles.textLabel}>
        {translate('groups.statistics.offer.text')}
      </Text>
      <Text style={styles.mutedTextLabel}>
        {translate('groups.statistics.offer.terms')}
      </Text>
      {!!errorKind && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.textLabel, styles.textDanger]}
          testID="group-statistics-offer-error">
          {translate(
            getGroupErrorTextPath(errorKind, 'groups.month.couldNotStart'),
          )}
        </Text>
      )}
      <View style={[styles.flexRow, styles.gap2, styles.mt1]}>
        <Button
          medium
          text={translate('groups.statistics.offer.accept')}
          onPress={accept}
          isLoading={isSending}
          isDisabled={isOffline}
          style={styles.flex1}
          innerStyles={styles.groupCardButton}
          testID="group-statistics-accept"
        />
        <Button
          medium
          text={translate('groups.statistics.offer.notNow')}
          onPress={putAway}
          isDisabled={isSending}
          innerStyles={[styles.groupCardButton, styles.bgTransparent]}
          testID="group-statistics-not-now"
        />
      </View>
      <GroupQuietLink
        text={translate('groups.statistics.offer.onlyFreeDays')}
        onPress={() =>
          Navigation.navigate(ROUTES.GROUP_SHARING.getRoute(groupID))
        }
        isDisabled={isSending}
        testID="group-statistics-only-free-days"
      />
    </View>
  );
}

StatisticsOffer.displayName = 'StatisticsOffer';

export default StatisticsOffer;
