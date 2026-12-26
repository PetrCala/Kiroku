import type {ReactNode} from 'react';
import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getMemberName} from '@libs/SessionRounds';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryTarget} from '@src/types/onyx/SessionEntries';

const UNCLAIMED_ICON_SIZE = 14;
const {UNCLAIMED_TARGET} = CONST.SHARED_SESSION;

type RoundPeopleProps = {
  /** Who the round is for, in the order to list them */
  memberIDs: UserID[];

  /** How many of its drinks are for nobody yet */
  unclaimedCount: number;

  /** The shared session, for the people's names and faces */
  sharedSession: Pick<SharedSession, 'member_profiles'> | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Whose drink the sheet is about, marked among the others */
  selectedTarget?: SessionEntryTarget;

  /** What tapping someone does, for those whose drink the user may open */
  getOnPress?: (target: SessionEntryTarget) => (() => void) | undefined;
};

type PillProps = {
  /** What the pill says, for a screen reader */
  label: string;
  onPress: (() => void) | undefined;
  isSelected: boolean;
  isUnclaimed?: boolean;
  testID?: string;
  children: ReactNode;
};

/** One pill: a button when there is something behind it. */
function Pill({
  label,
  onPress,
  isSelected,
  isUnclaimed = false,
  testID,
  children,
}: PillProps) {
  const styles = useThemeStyles();
  const style = [
    styles.roundPerson,
    isUnclaimed && styles.roundPersonUnclaimed,
    isSelected && styles.roundPersonSelected,
  ];
  if (!onPress) {
    return (
      <View style={style} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={label}
      accessibilityRole={CONST.ROLE.BUTTON}
      accessibilityState={{selected: isSelected}}
      onPress={onPress}
      // A pill is lower than a finger; pad its touch area.
      shouldUseAutoHitSlop
      wrapperStyle={styles.mw100}
      style={style}
      testID={testID}>
      {children}
    </PressableWithFeedback>
  );
}

/**
 * The people a round is for, by face and name, and the drinks still free. Whose
 * drink the user may open is a button.
 */
function RoundPeople({
  memberIDs,
  unclaimedCount,
  sharedSession,
  userID,
  selectedTarget,
  getOnPress,
}: RoundPeopleProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const nameOf = (memberID: UserID) =>
    memberID === userID
      ? translate('sharedSessionLive.drinkOwner.you')
      : (getMemberName(sharedSession, memberID) ??
        translate('sharedSessionLive.drinkOwner.someone'));

  const isUnclaimedSelected = selectedTarget === UNCLAIMED_TARGET;

  return (
    <View style={styles.roundPeople} testID="round-people">
      {memberIDs.map(memberID => (
        <Pill
          key={memberID}
          label={nameOf(memberID)}
          onPress={getOnPress?.(memberID)}
          isSelected={selectedTarget === memberID}
          testID={`round-person-${memberID}`}>
          <ProfileImage
            photoUrl={sharedSession?.member_profiles?.[memberID]?.photo_url}
            style={styles.sessionDrinkRowAvatar}
          />
          <Text
            style={[
              styles.roundPersonName,
              selectedTarget === memberID && styles.captureChipTextSelected,
            ]}
            numberOfLines={1}>
            {nameOf(memberID)}
          </Text>
        </Pill>
      ))}
      {unclaimedCount > 0 && (
        <Pill
          label={translate('sharedSessionTable.unclaimedCount', {
            count: unclaimedCount,
          })}
          onPress={getOnPress?.(UNCLAIMED_TARGET)}
          isSelected={isUnclaimedSelected}
          isUnclaimed
          testID="round-unclaimed">
          <Icon
            src={KirokuIcons.AddUser}
            width={UNCLAIMED_ICON_SIZE}
            height={UNCLAIMED_ICON_SIZE}
            fill={isUnclaimedSelected ? theme.textDark : theme.textSupporting}
          />
          <Text
            style={[
              styles.roundPersonName,
              isUnclaimedSelected
                ? styles.captureChipTextSelected
                : styles.textSupporting,
            ]}
            numberOfLines={1}>
            {translate('sharedSessionTable.unclaimedCount', {
              count: unclaimedCount,
            })}
          </Text>
        </Pill>
      )}
    </View>
  );
}

RoundPeople.displayName = 'RoundPeople';

export default RoundPeople;
export type {RoundPeopleProps};
