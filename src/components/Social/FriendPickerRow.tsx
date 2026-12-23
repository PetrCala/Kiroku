import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import SelectCircle from '@components/SelectCircle';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {Profile} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type FriendPickerRowProps = {
  /** The friend */
  userID: UserID;

  /** Their name and photo */
  profile: Pick<Profile, 'display_name' | 'photo_url'>;

  /**
   * Where a friend who can't be picked stands ("Already invited"). Without it
   * there is a circle to pick them.
   */
  statusText?: string;

  /** Puts a checkmark before the status: it's what the user just did */
  isStatusNew?: boolean;

  /** Whether they are picked */
  isSelected: boolean;

  /** No room is left for this friend, unless they are picked already */
  isAtLimit?: boolean;

  /** What picking them does, for a screen reader ("Invite Kuba") */
  selectLabel: string;

  /** Called when the row is tapped */
  onToggle: (userID: UserID) => void;

  /** The row is `<prefix>-<userID>`, the status `<prefix>-status-<userID>` */
  testIDPrefix: string;
};

/**
 * One friend in a list to pick from: their avatar and name, as on the friend
 * list, and on the right either a circle to pick them or where they stand (in
 * already, invited, can't be invited).
 */
function FriendPickerRow({
  userID,
  profile,
  statusText,
  isStatusNew = false,
  isSelected,
  isAtLimit = false,
  selectLabel,
  onToggle,
  testIDPrefix,
}: FriendPickerRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const isSelectable = !statusText;
  const isOutOfRoom = isAtLimit && !isSelected;
  const isDisabled = !isSelectable || isOutOfRoom;

  return (
    <PressableWithFeedback
      // A friend who can't be picked is read with their status, which a
      // screen reader would not reach on its own inside the row.
      accessibilityLabel={
        isSelectable ? selectLabel : `${profile.display_name}, ${statusText}`
      }
      accessibilityRole={CONST.ROLE.CHECKBOX}
      accessibilityState={{checked: isSelected, disabled: isDisabled}}
      // On web only this says it.
      aria-checked={isSelected}
      disabled={isDisabled}
      onPress={() => onToggle(userID)}
      testID={`${testIDPrefix}-${userID}`}
      // A friend who can't be picked is still listed in full: dimming the
      // whole row would read as an error, and their status says why.
      disabledStyle={styles.cursorDefault}
      style={[styles.userOverviewContainer, styles.alignItemsCenter]}>
      <View style={styles.userOverviewLeftContent}>
        <ProfileImage photoUrl={profile.photo_url} style={styles.avatarLarge} />
        <Text
          style={[styles.headerText, styles.ml3, styles.flexShrink1]}
          numberOfLines={1}
          ellipsizeMode="tail">
          {profile.display_name}
        </Text>
      </View>
      {isSelectable ? (
        <View style={isOutOfRoom ? styles.opacitySemiTransparent : undefined}>
          <SelectCircle isChecked={isSelected} />
        </View>
      ) : (
        <View style={[styles.flexRow, styles.alignItemsCenter, styles.ml2]}>
          {isStatusNew ? (
            <Icon
              src={KirokuIcons.Checkmark}
              small
              fill={theme.iconSuccessFill}
              additionalStyles={styles.mr1}
            />
          ) : null}
          <Text
            style={styles.textLabelSupporting}
            numberOfLines={1}
            testID={`${testIDPrefix}-status-${userID}`}>
            {statusText}
          </Text>
        </View>
      )}
    </PressableWithFeedback>
  );
}

FriendPickerRow.displayName = 'FriendPickerRow';

export default FriendPickerRow;
