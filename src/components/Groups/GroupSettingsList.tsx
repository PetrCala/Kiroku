import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import ConfirmModal from '@components/ConfirmModal';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import ScrollView from '@components/ScrollView';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useGroupStatisticsEnabled from '@hooks/useGroupStatisticsEnabled';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getGroupSharing} from '@libs/GroupStatistics/levels';
import Navigation from '@libs/Navigation/Navigation';
import {
  deleteGroup,
  getGroupErrorKind,
  resetGroupCode,
  setGroupCompare,
  updateGroup,
} from '@userActions/Group';
import {leaveGroup} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';
import type {LoadedGroupState} from './GroupScreenLayout';
import GroupSettingsRow, {GroupSettingsSwitch} from './GroupSettingsRow';
import SHARING_TEXTS from './statistics/sharingTexts';

/** What can be on its way to the server, or have failed there. */
type Change = 'invite' | 'reset' | 'compare' | 'leave' | 'delete';

/** What's asked about first. */
type Question = Extract<Change, 'reset' | 'leave' | 'delete'>;

const FAILED_TEXT: Record<Change, TranslationPaths> = {
  invite: 'groups.error.generic',
  reset: 'groups.settings.couldNotReset',
  compare: 'groups.month.couldNotStart',
  leave: 'groups.settings.couldNotLeave',
  delete: 'groups.settings.couldNotDelete',
};

type GroupSettingsListProps = {
  groupID: GroupID;

  /** The group, the user's role in it and what that allows */
  state: LoadedGroupState;

  /** The user is leaving the group or deleting it, or that failed */
  onEndingChange: (isEnding: boolean) => void;
};

/**
 * A group's settings (docs/groups.md, 4.7): the group itself for its admins, the
 * user's own part in it for everybody, and for the owner the ways to pass it on
 * or end it. Nothing changes until the server says so, except the switches,
 * which show where they're going.
 */
function GroupSettingsList({
  groupID,
  state,
  onEndingChange,
}: GroupSettingsListProps) {
  const {group, role, permissions, isOffline} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isHiddenFromAll =
    useCurrentUserDataVisibility()?.hide_from_all === true;
  const isStatisticsEnabled = useGroupStatisticsEnabled();
  const isStillInFront = useIsStillInFront();
  const [change, setChange] = useState<Change>();
  const [failure, setFailure] = useState<{change: Change; text: string}>();
  const [question, setQuestion] = useState<Question>();
  const [isLinkReset, setIsLinkReset] = useState(false);

  const isOwner = role === CONST.GROUP.ROLE.OWNER;
  const isLastOne = isOwner && Object.keys(group.members).length === 1;
  const canChange = !isOffline && !change;

  const run = (
    kind: Change,
    request: Promise<unknown>,
    failedText = FAILED_TEXT[kind],
  ): Promise<boolean> => {
    setFailure(undefined);
    setChange(kind);
    return request
      .then(() => true)
      .catch((error: unknown) => {
        setFailure({
          change: kind,
          text: translate(
            getGroupErrorTextPath(getGroupErrorKind(error), failedText),
          ),
        });
        return false;
      })
      .finally(() => setChange(undefined));
  };

  const getErrorText = (kind: Change) =>
    failure?.change === kind ? failure.text : undefined;

  // The group is gone for the user once this is through, and so are its screens.
  const end = (kind: 'leave' | 'delete', request: Promise<void>) => {
    onEndingChange(true);
    run(kind, request).then(isDone => {
      if (isDone && isStillInFront()) {
        Navigation.dismissModal();
        return;
      }
      // Whoever comes back to it later reads that the group is gone.
      onEndingChange(false);
    });
  };

  const resetLink = () => {
    setIsLinkReset(false);
    run('reset', resetGroupCode(groupID)).then(setIsLinkReset);
  };

  const openLeaving = () => {
    if (isOwner && !isLastOne) {
      Navigation.navigate(ROUTES.GROUP_HAND_OVER.getRoute(groupID, true));
      return;
    }
    setQuestion('leave');
  };

  const closeQuestion = () => setQuestion(undefined);

  // A switch on its way shows the other side already.
  const isInviteOn =
    (group.members_can_invite !== false) !== (change === 'invite');
  const isCompareOn = (group.shares_month === true) !== (change === 'compare');
  // Hiding from everybody takes the user's row away. It doesn't take back what
  // they agreed to, so the switch still shows that and still turns off.
  const canSwitchCompare = canChange && (isCompareOn || !isHiddenFromAll);

  const isAdmin =
    permissions.canEdit ||
    permissions.canSetWhoInvites ||
    permissions.canResetLink;

  return (
    <>
      <ScrollView
        contentContainerStyle={[styles.pt3, styles.pb5]}
        testID="group-settings-list">
        {isAdmin ? (
          <View style={styles.groupSettingsCard}>
            {permissions.canEdit ? (
              <GroupSettingsRow
                title={translate('groups.settings.nameAndPicture')}
                icon={KirokuIcons.Edit}
                isLink
                onPress={() =>
                  Navigation.navigate(ROUTES.GROUP_EDIT.getRoute(groupID))
                }
                testID="group-settings-edit"
              />
            ) : null}
            {permissions.canSetWhoInvites ? (
              <GroupSettingsSwitch
                title={translate('groups.settings.membersCanInvite')}
                detail={translate(
                  'groups.settings.membersCanInviteDescription',
                )}
                icon={KirokuIcons.AddUser}
                isOn={isInviteOn}
                onToggle={isOn => {
                  run(
                    'invite',
                    updateGroup(groupID, {members_can_invite: isOn}),
                  );
                }}
                isDisabled={!canChange}
                errorText={getErrorText('invite')}
                testID="group-settings-members-can-invite"
              />
            ) : null}
            {permissions.canResetLink ? (
              <GroupSettingsRow
                title={translate('groups.settings.resetLink')}
                detail={
                  isLinkReset
                    ? translate('groups.settings.resetDone')
                    : undefined
                }
                icon={KirokuIcons.RotateLeft}
                onPress={() => setQuestion('reset')}
                isDisabled={!canChange}
                isBusy={change === 'reset'}
                errorText={getErrorText('reset')}
                testID="group-settings-reset-link"
              />
            ) : null}
          </View>
        ) : null}
        <View style={styles.groupSettingsCard}>
          {isStatisticsEnabled ? (
            // More than on and off, so it's a screen of its own.
            <GroupSettingsRow
              title={translate('groups.sharing.title')}
              detail={translate(SHARING_TEXTS[getGroupSharing(group)].title)}
              icon={KirokuIcons.Statistics}
              isLink
              onPress={() =>
                Navigation.navigate(ROUTES.GROUP_SHARING.getRoute(groupID))
              }
              testID="group-settings-sharing"
            />
          ) : (
            <GroupSettingsSwitch
              title={translate('groups.settings.compare')}
              detail={translate(
                isHiddenFromAll
                  ? 'groups.month.hiddenFromAll'
                  : 'groups.settings.compareDescription',
              )}
              icon={KirokuIcons.Statistics}
              isOn={isCompareOn}
              onToggle={isOn => {
                run(
                  'compare',
                  setGroupCompare(groupID, isOn),
                  isOn
                    ? 'groups.month.couldNotStart'
                    : 'groups.month.couldNotStop',
                );
              }}
              isDisabled={!canSwitchCompare}
              errorText={getErrorText('compare')}
              testID="group-settings-compare">
              {isHiddenFromAll ? (
                <View style={[styles.alignItemsStart, styles.mt1]}>
                  <Button
                    small
                    text={translate('groups.month.openPrivacy')}
                    onPress={() => Navigation.navigate(ROUTES.SETTINGS_PRIVACY)}
                    shouldUseAutoHitSlop
                    testID="group-settings-open-privacy"
                  />
                </View>
              ) : null}
            </GroupSettingsSwitch>
          )}
        </View>
        <View style={styles.groupSettingsCard}>
          <GroupSettingsRow
            title={translate('groups.settings.report')}
            icon={KirokuIcons.Info}
            isLink
            onPress={() =>
              Navigation.navigate(ROUTES.GROUP_REPORT.getRoute(groupID))
            }
            testID="group-settings-report"
          />
          {permissions.canHandOver ? (
            <GroupSettingsRow
              title={translate('groups.settings.handOver')}
              icon={KirokuIcons.Crown}
              isLink
              onPress={() =>
                Navigation.navigate(ROUTES.GROUP_HAND_OVER.getRoute(groupID))
              }
              testID="group-settings-hand-over"
            />
          ) : null}
          <GroupSettingsRow
            title={translate('groups.settings.leave')}
            icon={KirokuIcons.Exit}
            onPress={openLeaving}
            isDisabled={!canChange}
            isBusy={change === 'leave'}
            errorText={getErrorText('leave')}
            testID="group-settings-leave"
          />
          {permissions.canDelete ? (
            <GroupSettingsRow
              title={translate('groups.settings.delete')}
              icon={KirokuIcons.Delete}
              isDanger
              onPress={() => setQuestion('delete')}
              isDisabled={!canChange}
              isBusy={change === 'delete'}
              errorText={getErrorText('delete')}
              testID="group-settings-delete"
            />
          ) : null}
        </View>
      </ScrollView>
      <ConfirmModal
        title={translate('groups.settings.resetTitle')}
        prompt={translate('groups.settings.resetPrompt')}
        confirmText={translate('groups.settings.resetConfirm')}
        cancelText={translate('common.cancel')}
        isVisible={question === 'reset'}
        onConfirm={() => {
          closeQuestion();
          resetLink();
        }}
        onCancel={closeQuestion}
        shouldShowCancelButton
      />
      <ConfirmModal
        danger
        title={translate('groups.settings.leaveTitle', {groupName: group.name})}
        prompt={translate(
          isLastOne
            ? 'groups.settings.leaveLastPrompt'
            : 'groups.settings.leavePrompt',
        )}
        confirmText={translate('groups.settings.leaveConfirm')}
        cancelText={translate('groups.settings.stay')}
        isVisible={question === 'leave'}
        onConfirm={() => {
          closeQuestion();
          end('leave', leaveGroup(groupID));
        }}
        onCancel={closeQuestion}
        shouldShowCancelButton
      />
      <ConfirmModal
        danger
        title={translate('groups.settings.deleteTitle', {
          groupName: group.name,
        })}
        prompt={translate('groups.settings.deletePrompt')}
        confirmText={translate('groups.settings.deleteConfirm')}
        cancelText={translate('common.cancel')}
        isVisible={question === 'delete'}
        onConfirm={() => {
          closeQuestion();
          end('delete', deleteGroup(groupID));
        }}
        onCancel={closeQuestion}
        shouldShowCancelButton
      />
    </>
  );
}

GroupSettingsList.displayName = 'GroupSettingsList';

export default GroupSettingsList;
