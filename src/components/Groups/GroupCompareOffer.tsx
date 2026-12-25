import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import Navigation from '@libs/Navigation/Navigation';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';
import GroupQuietLink from './GroupQuietLink';

type GroupCompareOfferProps = {
  /**
   * What saying yes shares: the month alone (docs/groups.md, 6.3), or with
   * `GROUP_STATISTICS` on all the figures (docs/group-statistics.md, 6.1).
   */
  about: 'month' | 'statistics';
  groupID: GroupID;
  isOffline: boolean;

  /** Called once the user has put the offer away, which is kept here */
  onNotNow: () => void;
};

/**
 * Asks before anything is compared. Saying yes shares something, so the card
 * says what and with whom, the button does nothing else, and it isn't yellow:
 * nobody is pushed into it. "Not now" puts it away for this group, on this
 * device.
 *
 * The line under the buttons of the one about statistics agrees to nothing. It
 * opens the screen where that choice stands next to the others, each with what
 * it shows.
 */
function GroupCompareOffer({
  about,
  groupID,
  isOffline,
  onNotNow,
}: GroupCompareOfferProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [isSending, setIsSending] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();
  const isAboutStatistics = about === 'statistics';

  // The group comes back with the answer, and this card goes away with it.
  const accept = () => {
    setErrorKind(undefined);
    setIsSending(true);
    GroupActions.setGroupCompare(groupID, isAboutStatistics ? 'amounts' : true)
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
      // The link at the end brings room of its own.
      style={[styles.groupCard, styles.gap2, isAboutStatistics && styles.pb1]}
      testID={`group-${about}-offer`}>
      <Text accessibilityRole="header" style={styles.headerText}>
        {translate(`groups.${about}.offer.title`)}
      </Text>
      <Text style={styles.textLabel}>
        {translate(`groups.${about}.offer.text`)}
      </Text>
      <Text style={styles.mutedTextLabel}>
        {translate(`groups.${about}.offer.terms`)}
      </Text>
      {!!errorKind && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.textLabel, styles.textDanger]}
          testID={`group-${about}-offer-error`}>
          {translate(
            getGroupErrorTextPath(errorKind, 'groups.month.couldNotStart'),
          )}
        </Text>
      )}
      <View style={[styles.flexRow, styles.gap2, styles.mt1]}>
        <Button
          medium
          text={translate(`groups.${about}.offer.accept`)}
          onPress={accept}
          isLoading={isSending}
          isDisabled={isOffline}
          style={styles.flex1}
          innerStyles={styles.groupCardButton}
          testID={`group-${about}-accept`}
        />
        <Button
          medium
          text={translate(`groups.${about}.offer.notNow`)}
          onPress={putAway}
          isDisabled={isSending}
          innerStyles={[styles.groupCardButton, styles.bgTransparent]}
          testID={`group-${about}-not-now`}
        />
      </View>
      {!!isAboutStatistics && (
        <GroupQuietLink
          text={translate('groups.statistics.offer.onlyFreeDays')}
          onPress={() =>
            Navigation.navigate(ROUTES.GROUP_SHARING.getRoute(groupID))
          }
          isDisabled={isSending}
          testID="group-statistics-only-free-days"
        />
      )}
    </View>
  );
}

GroupCompareOffer.displayName = 'GroupCompareOffer';

export default GroupCompareOffer;
