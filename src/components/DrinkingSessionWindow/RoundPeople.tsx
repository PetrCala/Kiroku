import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getMemberName} from '@libs/SessionRounds';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

const UNCLAIMED_ICON_SIZE = 14;

type RoundPeopleProps = {
  /** Who the round is for, in the order to list them */
  memberIDs: UserID[];

  /** How many of its drinks are for nobody yet */
  unclaimedCount: number;

  /** The shared session, for the people's names and faces */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;
};

/** The people a round is for, by face and name, and the drinks still free. */
function RoundPeople({
  memberIDs,
  unclaimedCount,
  sharedSession,
  userID,
}: RoundPeopleProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const nameOf = (memberID: UserID) =>
    memberID === userID
      ? translate('sharedSessionLive.drinkOwner.you')
      : (getMemberName(sharedSession, memberID) ??
        translate('sharedSessionLive.drinkOwner.someone'));

  return (
    <View style={styles.roundPeople} testID="round-people">
      {memberIDs.map(memberID => (
        <View key={memberID} style={styles.roundPerson}>
          <ProfileImage
            photoUrl={sharedSession?.member_profiles?.[memberID]?.photo_url}
            style={styles.sessionDrinkRowAvatar}
          />
          <Text style={styles.roundPersonName} numberOfLines={1}>
            {nameOf(memberID)}
          </Text>
        </View>
      ))}
      {unclaimedCount > 0 && (
        <View
          style={[styles.roundPerson, styles.roundPersonUnclaimed]}
          testID="round-unclaimed">
          <Icon
            src={KirokuIcons.AddUser}
            width={UNCLAIMED_ICON_SIZE}
            height={UNCLAIMED_ICON_SIZE}
            fill={theme.textSupporting}
          />
          <Text
            style={[styles.roundPersonName, styles.textSupporting]}
            numberOfLines={1}>
            {translate('sharedSessionTable.unclaimedCount', {
              count: unclaimedCount,
            })}
          </Text>
        </View>
      )}
    </View>
  );
}

RoundPeople.displayName = 'RoundPeople';

export default RoundPeople;
export type {RoundPeopleProps};
