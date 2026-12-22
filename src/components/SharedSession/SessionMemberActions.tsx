import React, {useRef, useState} from 'react';
import type {View} from 'react-native';
import ConfirmModal from '@components/ConfirmModal';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {isActiveSessionMember} from '@libs/SharedSessionRights';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import type {DrinkingSessionId, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type SessionMemberActionsProps = {
  /** The session the person is in, or is invited to */
  sessionId: DrinkingSessionId;

  /** The whole shared session */
  sharedSession: SharedSession;

  /** The person. Kept while the menu closes, so it doesn't change. */
  userID: UserID;

  /** Whether the user is still the host and the person still in or invited */
  canManage: boolean;

  isMenuVisible: boolean;

  onMenuClose: () => void;
};

/**
 * What the host can do about one person: make them the host or remove them,
 * each after a question, since the host can't take either back. An invite
 * nobody has answered is taken back at once; it can be sent again.
 */
function SessionMemberActions({
  sessionId,
  sharedSession,
  userID,
  canManage,
  isMenuVisible,
  onMenuClose,
}: SessionMemberActionsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);
  const [isHostConfirmVisible, setIsHostConfirmVisible] = useState(false);
  const [isRemoveConfirmVisible, setIsRemoveConfirmVisible] = useState(false);
  // The session can change hands, or the person leave, under an open question.
  // It closes then, and doesn't come back if the host does.
  if (!canManage && (isHostConfirmVisible || isRemoveConfirmVisible)) {
    setIsHostConfirmVisible(false);
    setIsRemoveConfirmVisible(false);
  }

  const displayName =
    sharedSession.member_profiles?.[userID]?.display_name ??
    translate('common.unknown');

  const menuItems: PopoverMenuItem[] = isActiveSessionMember(
    sharedSession,
    userID,
  )
    ? [
        {
          text: translate('sharedSessionAdmin.makeHost'),
          icon: KirokuIcons.Crown,
          iconFill: theme.icon,
          onSelected: () => setIsHostConfirmVisible(true),
        },
        {
          text: translate('sharedSessionAdmin.remove'),
          icon: KirokuIcons.RemoveUser,
          iconFill: theme.danger,
          titleStyle: styles.textDanger,
          onSelected: () => setIsRemoveConfirmVisible(true),
        },
      ]
    : [
        {
          text: translate('sharedSessionAdmin.takeBackInvite'),
          icon: KirokuIcons.RemoveUser,
          iconFill: theme.danger,
          titleStyle: styles.textDanger,
          onSelected: () =>
            SharedSessionOps.removeSessionMember(sessionId, userID),
        },
      ];

  return (
    <>
      <PopoverMenu
        headerText={displayName}
        isVisible={isMenuVisible}
        onClose={onMenuClose}
        onItemSelected={onMenuClose}
        menuItems={menuItems}
        anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
        anchorRef={anchorRef}
        fromSidebarMediumScreen={false}
      />
      <ConfirmModal
        title={translate('sharedSessionAdmin.makeHostTitle', {displayName})}
        prompt={translate('sharedSessionAdmin.makeHostPrompt')}
        confirmText={translate('sharedSessionAdmin.makeHost')}
        cancelText={translate('common.cancel')}
        isVisible={isHostConfirmVisible}
        onConfirm={() => {
          setIsHostConfirmVisible(false);
          SharedSessionOps.transferSessionAdmin(sessionId, userID);
        }}
        onCancel={() => setIsHostConfirmVisible(false)}
        shouldShowCancelButton
      />
      <ConfirmModal
        danger
        title={translate('sharedSessionAdmin.removeTitle', {displayName})}
        prompt={translate('sharedSessionAdmin.removePrompt')}
        confirmText={translate('sharedSessionAdmin.removeConfirm')}
        cancelText={translate('common.cancel')}
        isVisible={isRemoveConfirmVisible}
        onConfirm={() => {
          setIsRemoveConfirmVisible(false);
          SharedSessionOps.removeSessionMember(sessionId, userID);
        }}
        onCancel={() => setIsRemoveConfirmVisible(false)}
        shouldShowCancelButton
      />
    </>
  );
}

SessionMemberActions.displayName = 'SessionMemberActions';

export default SessionMemberActions;
export type {SessionMemberActionsProps};
