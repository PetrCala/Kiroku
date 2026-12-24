import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import type {GroupInviteEntry} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import {respondToGroupInvite} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import GroupTile from './GroupTile';

type GroupInviteRowProps = {
  invite: GroupInviteEntry;

  /** The name of whoever sent it, once it's known */
  inviterName: string | undefined;

  /** Runs the press on a button, unless the rows have only just moved */
  onAnswer: (press: () => void) => void;
};

/**
 * An invite to a group that waits for an answer, as one row on the Friends tab:
 * the group, who sent it, a quiet decline and a yellow Join. Join and the row
 * itself open the join screen, which says what joining means, so nobody is in a
 * group after a single tap (docs/groups.md, 4.5).
 */
function GroupInviteRow({invite, inviterName, onAnswer}: GroupInviteRowProps) {
  const {groupID, name, icon} = invite;
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const [isDeclining, setIsDeclining] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  const invitedYou = inviterName
    ? translate('groups.invites.invitedYou', {displayName: inviterName})
    : translate('groups.invites.someoneInvitedYou');
  const isDeclineDisabled = isDeclining || isOffline;

  const openInvite = () =>
    Navigation.navigate(ROUTES.GROUP_INVITED.getRoute(groupID));

  const decline = () => {
    setErrorKind(undefined);
    setIsDeclining(true);
    respondToGroupInvite(groupID, false)
      .catch((error: unknown) => setErrorKind(getGroupErrorKind(error)))
      .finally(() => setIsDeclining(false));
  };

  return (
    <View testID={`group-invite-row-${groupID}`}>
      <View style={[styles.flexRow, styles.alignItemsCenter, styles.pr4]}>
        <PressableWithFeedback
          accessibilityLabel={`${name}, ${invitedYou}`}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={openInvite}
          wrapperStyle={styles.flex1}
          style={styles.groupInviteRowContent}
          testID={`group-invite-open-${groupID}`}>
          <GroupTile icon={icon} name={name} size={52} />
          <View style={[styles.flex1, styles.gap1]}>
            {/* On a narrow phone the two buttons leave little for either. */}
            <Text style={styles.headerText} numberOfLines={2}>
              {name}
            </Text>
            <Text style={styles.mutedTextLabel} numberOfLines={2}>
              {invitedYou}
            </Text>
          </View>
        </PressableWithFeedback>
        <PressableWithFeedback
          accessibilityLabel={translate('groups.invites.declineA11y', {
            groupName: name,
          })}
          accessibilityRole={CONST.ROLE.BUTTON}
          disabled={isDeclineDisabled}
          onPress={() => onAnswer(decline)}
          // The round button is smaller than a finger; pad its touch area to 44.
          shouldUseAutoHitSlop
          style={[
            styles.roundDeclineButton,
            styles.alignItemsCenter,
            styles.justifyContentCenter,
            isDeclineDisabled && styles.opacitySemiTransparent,
          ]}
          testID={`group-invite-decline-${groupID}`}>
          <Icon
            src={KirokuIcons.Close}
            width={variables.iconSizeExtraSmall}
            height={variables.iconSizeExtraSmall}
            fill={theme.icon}
          />
        </PressableWithFeedback>
        {/* `Button` gives its `style` to two views, so a margin counts twice. */}
        <View style={styles.ml2}>
          <Button
            success
            small
            text={translate('groups.invites.join')}
            accessibilityLabel={translate('groups.invites.joinA11y', {
              groupName: name,
            })}
            onPress={() => onAnswer(openInvite)}
            isDisabled={isDeclining}
            shouldUseAutoHitSlop
            testID={`group-invite-join-${groupID}`}
          />
        </View>
      </View>
      {!!errorKind && (
        <Text
          accessibilityRole="alert"
          style={[styles.textLabelError, styles.ph4, styles.pb2]}
          testID={`group-invite-error-${groupID}`}>
          {translate(
            getGroupErrorTextPath(errorKind, 'groups.invites.declineFailed'),
          )}
        </Text>
      )}
    </View>
  );
}

GroupInviteRow.displayName = 'GroupInviteRow';

export default GroupInviteRow;
