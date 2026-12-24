import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
import ScrollView from '@components/ScrollView';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getHandOverCandidates} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import {handOverGroup, leaveGroup} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import GroupChoiceRow from './GroupChoiceRow';
import type {LoadedGroupState} from './GroupScreenLayout';

type GroupHandOverViewProps = {
  groupID: GroupID;
  state: LoadedGroupState;

  /** Whether the user leaves as soon as somebody has taken over */
  isLeaving: boolean;

  /** The group is changing hands, so the user stops being its owner, or not */
  onEndingChange: (isEnding: boolean) => void;
};

/**
 * Picking who gets a group (docs/groups.md, 4.7 and 5.2). Whoever has been in it
 * the longest is picked at first. The button says all that will happen, so
 * nothing is asked after it.
 */
function GroupHandOverView({
  groupID,
  state,
  isLeaving,
  onEndingChange,
}: GroupHandOverViewProps) {
  const {group, userID: myID, isOffline} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isStillInFront = useIsStillInFront();
  const [pickedID, setPickedID] = useState<UserID>();
  const [isSending, setIsSending] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  const candidates = getHandOverCandidates(group, myID);
  // Whoever the user picked may have left since. Then nobody is picked: another
  // person doesn't slip in under the button.
  const newOwner = pickedID
    ? candidates.find(({userID}) => userID === pickedID)
    : candidates.at(0);

  if (candidates.length === 0) {
    return (
      <View
        style={[styles.fullScreenCenteredContent, styles.ph5]}
        testID="group-hand-over-nobody">
        <Text style={[styles.textNormal, styles.textAlignCenter]}>
          {translate('groups.handOver.nobody')}
        </Text>
      </View>
    );
  }

  const submit = () => {
    if (!newOwner || isSending) {
      return;
    }
    setIsSending(true);
    setErrorKind(undefined);
    onEndingChange(true);
    const request = isLeaving
      ? leaveGroup(groupID, newOwner.userID)
      : handOverGroup(groupID, newOwner.userID);
    request
      .then(() => {
        if (!isStillInFront()) {
          onEndingChange(false);
          return;
        }
        if (isLeaving) {
          Navigation.dismissModal();
          return;
        }
        Navigation.goBack(ROUTES.GROUP_SETTINGS.getRoute(groupID));
      })
      .catch((error: unknown) => {
        onEndingChange(false);
        setErrorKind(getGroupErrorKind(error));
        setIsSending(false);
      });
  };

  return (
    <>
      <ScrollView contentContainerStyle={[styles.pt3, styles.pb5]}>
        <View style={[styles.ph5, styles.pb4, styles.gap2]}>
          <Text style={styles.textNormal}>
            {translate(
              isLeaving
                ? 'groups.handOver.explainLeaving'
                : 'groups.handOver.explain',
            )}
          </Text>
          {isLeaving ? (
            <Text style={styles.groupRowDetail}>
              {translate('groups.settings.leavePrompt')}
            </Text>
          ) : null}
        </View>
        <View
          accessibilityRole={CONST.ROLE.RADIOGROUP}
          accessibilityLabel={translate('groups.handOver.title')}
          style={styles.groupSettingsCard}
          testID="group-hand-over-list">
          {candidates.map(({userID, member, profile}) => (
            <GroupChoiceRow
              key={userID}
              title={profile?.display_name ?? translate('groups.someone')}
              detail={
                member.role === CONST.GROUP.ROLE.ADMIN
                  ? translate('groups.roles.admin')
                  : undefined
              }
              isPicked={userID === newOwner?.userID}
              isDisabled={isSending}
              onPick={() => setPickedID(userID)}
              testID={`group-hand-over-${userID}`}>
              <SessionMemberAvatar
                photoUrl={profile?.photo_url}
                isHost={false}
                place="list"
              />
            </GroupChoiceRow>
          ))}
        </View>
      </ScrollView>
      <FixedFooter style={styles.pt3}>
        {!!errorKind && (
          <Text
            accessibilityRole="alert"
            style={[
              styles.groupRowDetail,
              styles.textAlignCenter,
              styles.textDanger,
              styles.mb3,
            ]}
            testID="group-hand-over-error">
            {translate(
              getGroupErrorTextPath(
                errorKind,
                isLeaving
                  ? 'groups.settings.couldNotLeave'
                  : 'groups.handOver.couldNotHandOver',
              ),
            )}
          </Text>
        )}
        <Button
          success
          large
          text={translate(
            isLeaving
              ? 'groups.handOver.submitAndLeave'
              : 'groups.handOver.submit',
          )}
          onPress={submit}
          isLoading={isSending}
          isDisabled={!newOwner || isOffline}
          testID="group-hand-over-submit"
        />
      </FixedFooter>
    </>
  );
}

GroupHandOverView.displayName = 'GroupHandOverView';

export default GroupHandOverView;
