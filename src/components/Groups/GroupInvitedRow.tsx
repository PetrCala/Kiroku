import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupInvitedEntry} from '@libs/GroupUtils';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type GroupInvitedRowProps = {
  entry: GroupInvitedEntry;

  /** Whether it was the user who invited them */
  isInvitedByMe: boolean;

  /** The name of whoever invited them, if it's known */
  inviterName: string | undefined;

  /** The invite is being taken back */
  isBusy: boolean;

  /** Why it couldn't be, if it couldn't */
  errorText: string | undefined;

  onTakeBack: (userID: UserID) => void;
};

/** Somebody invited to a group who hasn't answered yet (docs/groups.md, 4.6). */
function GroupInvitedRow({
  entry,
  isInvitedByMe,
  inviterName,
  isBusy,
  errorText,
  onTakeBack,
}: GroupInvitedRowProps) {
  const {userID, profile, canWithdraw} = entry;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const name = profile?.display_name ?? translate('groups.someone');

  return (
    <View testID={`group-invited-${userID}`}>
      <View style={styles.groupMemberRow}>
        <View style={[styles.flex1, styles.groupMemberRowContent]}>
          <SessionMemberAvatar
            photoUrl={profile?.photo_url}
            isHost={false}
            place="list"
          />
          <View style={styles.flex1}>
            <Text style={styles.groupRowTitle} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.groupRowDetail} numberOfLines={1}>
              {isInvitedByMe
                ? translate('groups.members.invitedByYou')
                : translate('groups.members.invitedBy', {
                    displayName: inviterName ?? translate('groups.someone'),
                  })}
            </Text>
          </View>
        </View>
        {canWithdraw ? (
          <Button
            small
            text={translate('groups.members.takeBack')}
            accessibilityLabel={translate('groups.members.takeBackA11y', {
              displayName: name,
            })}
            onPress={() => onTakeBack(userID)}
            isLoading={isBusy}
            isDisabled={isOffline}
            shouldUseAutoHitSlop
            testID={`group-invited-take-back-${userID}`}
          />
        ) : null}
      </View>
      {!!errorText && (
        <Text
          accessibilityRole="alert"
          style={[styles.textLabelError, styles.pb2]}
          testID={`group-invited-error-${userID}`}>
          {errorText}
        </Text>
      )}
    </View>
  );
}

GroupInvitedRow.displayName = 'GroupInvitedRow';

export default GroupInvitedRow;
