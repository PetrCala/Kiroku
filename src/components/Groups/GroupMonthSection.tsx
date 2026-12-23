import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import FriendListSectionHeader from '@components/Social/FriendListSectionHeader';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import type {GroupMonthsState} from '@hooks/useGroupMonths';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  getFriendsInGroup,
  getGroupMonthRows,
  getGroupMonthToShow,
} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {Group, GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {GroupMonthContent} from './getGroupMonthContent';
import GroupMonthOffer from './GroupMonthOffer';
import GroupMonthPerson from './GroupMonthPerson';
import GroupMonthProblem from './GroupMonthProblem';
import GroupMonthSkeleton from './GroupMonthSkeleton';
import GroupPageLine from './GroupPageLine';

/** The user and three more. "See everyone" has the rest. */
const MAX_ROWS = 4;

type GroupMonthSectionProps = {
  groupID: GroupID;
  group: Group;
  userID: UserID | undefined;
  isOffline: boolean;

  /** The month as the page read it */
  monthsState: GroupMonthsState;

  /** What of it there is to show */
  content: GroupMonthContent;
};

/**
 * The month on a group's page (docs/groups.md, 6): the user, up to three
 * friends by name, and the way to everybody. It's never sorted by the numbers,
 * so the first four aren't the best or the worst four.
 *
 * The offer waits until there's a friend here to compare with. Once it's been
 * put away it's one line, which opens it for this visit only: an offer that's
 * back every time would be pressure to share. The settings have it all the time.
 */
function GroupMonthSection({
  groupID,
  group,
  userID,
  isOffline,
  monthsState,
  content,
}: GroupMonthSectionProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const {friends, blocked} = useCurrentUserData();
  const {months, refresh} = monthsState;
  const friendCount = getFriendsInGroup(group, userID, friends, blocked).length;
  const [foldedOffers, foldedOffersMeta] = useOnyx(
    ONYXKEYS.GROUP_MONTH_OFFERS_FOLDED,
  );
  const [isOfferOpened, setIsOfferOpened] = useState(false);

  if (content === 'offer') {
    if (friendCount === 0 || foldedOffersMeta.status !== 'loaded') {
      return null;
    }
    return foldedOffers?.[groupID] && !isOfferOpened ? (
      <GroupPageLine
        text={translate('groups.month.offer.folded')}
        icon={KirokuIcons.Calendar}
        opensInPlace
        onPress={() => setIsOfferOpened(true)}
        testID="group-month-offer-folded"
      />
    ) : (
      <View style={styles.pt2}>
        <GroupMonthOffer
          groupID={groupID}
          isOffline={isOffline}
          onNotNow={() => setIsOfferOpened(false)}
        />
      </View>
    );
  }

  const monthKey = getGroupMonthToShow(months);
  const rows = getGroupMonthRows({
    group,
    month: months?.[monthKey],
    userID,
    friends,
    locale: preferredLocale,
  });

  const renderContent = () => {
    if (content === 'loading') {
      return (
        <GroupMonthSkeleton rowCount={Math.min(friendCount + 1, MAX_ROWS)} />
      );
    }
    if (content !== 'rows') {
      return (
        <GroupMonthProblem
          content={content}
          onRetry={() => {
            refresh();
          }}
        />
      );
    }
    return (
      <>
        {rows.slice(0, MAX_ROWS).map(row => (
          <GroupMonthPerson key={row.userID} row={row} />
        ))}
        {rows.length < 2 && (
          <Text
            style={[styles.mutedTextLabel, styles.ph4, styles.pb2]}
            testID="group-month-only-you">
            {translate('groups.month.onlyYou')}
          </Text>
        )}
        <Text
          style={[styles.mutedTextLabel, styles.ph4, styles.pt1]}
          testID="group-month-note">
          {translate('groups.month.note')}
        </Text>
        <GroupPageLine
          text={translate('groups.month.seeEveryone')}
          onPress={() =>
            Navigation.navigate(ROUTES.GROUP_MONTH.getRoute(groupID))
          }
          testID="group-month-see-everyone"
        />
      </>
    );
  };

  return (
    <View testID="group-month">
      <FriendListSectionHeader
        title={translate(
          monthKey === 'previous'
            ? 'groups.month.lastMonth'
            : 'groups.month.title',
        )}
      />
      {renderContent()}
    </View>
  );
}

GroupMonthSection.displayName = 'GroupMonthSection';

export default GroupMonthSection;
