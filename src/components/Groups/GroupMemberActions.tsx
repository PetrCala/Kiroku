import React, {useRef, useState} from 'react';
import type {View} from 'react-native';
import ConfirmModal from '@components/ConfirmModal';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getGroupMemberPermissions, getGroupRole} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import {blockUser} from '@userActions/Block';
import ROUTES from '@src/ROUTES';
import type {Group} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** What the menu asks about before it's done. */
type Question = 'makeAdmin' | 'remove' | 'block';

type GroupMemberActionsProps = {
  group: Group;

  /** The signed-in user */
  myID: UserID | undefined;

  /** The person the menu is about. Kept while it closes, so it doesn't change */
  userID: UserID;

  /** Their name, as it was when the menu opened */
  name: string;

  isMenuVisible: boolean;

  onMenuClose: () => void;

  onSetAdmin: (userID: UserID, isAdmin: boolean) => void;

  onRemove: (userID: UserID) => void;
};

/**
 * What the user can do about one person in a group: change their role or remove
 * them, as far as the user's own role goes, and block or report them like
 * anywhere else in the app. The changes to the group need a connection.
 */
function GroupMemberActions({
  group,
  myID,
  userID,
  name,
  isMenuVisible,
  onMenuClose,
  onSetAdmin,
  onRemove,
}: GroupMemberActionsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);
  const [question, setQuestion] = useState<Question>();

  const {canRemove, canMakeAdmin, canUnmakeAdmin} = getGroupMemberPermissions(
    group,
    myID,
    userID,
  );
  const isHere = !!getGroupRole(group, userID);

  // Roles can change, and the person can leave, under an open menu or question.
  // It closes then, and doesn't come back when that changes again.
  const isAskable = {
    makeAdmin: canMakeAdmin,
    remove: canRemove,
    block: isHere,
  };
  if (question && !isAskable[question]) {
    setQuestion(undefined);
  }
  const isOpen = isMenuVisible ? isHere : false;

  const menuItems: PopoverMenuItem[] = [];
  if (canMakeAdmin) {
    menuItems.push({
      text: translate('groups.members.makeAdmin'),
      icon: KirokuIcons.Gear,
      iconFill: theme.icon,
      disabled: isOffline,
      onSelected: () => setQuestion('makeAdmin'),
    });
  }
  if (canUnmakeAdmin) {
    menuItems.push({
      text: translate('groups.members.unmakeAdmin'),
      icon: KirokuIcons.Minus,
      iconFill: theme.icon,
      disabled: isOffline,
      onSelected: () => onSetAdmin(userID, false),
    });
  }
  menuItems.push(
    {
      text: translate('groups.members.block'),
      icon: KirokuIcons.Lock,
      iconFill: theme.icon,
      onSelected: () => setQuestion('block'),
    },
    {
      text: translate('groups.members.report'),
      icon: KirokuIcons.Info,
      iconFill: theme.icon,
      onSelected: () =>
        Navigation.navigate(ROUTES.PROFILE_REPORT_USER.getRoute(userID)),
    },
  );
  if (canRemove) {
    menuItems.push({
      text: translate('groups.members.remove'),
      icon: KirokuIcons.RemoveUser,
      iconFill: theme.danger,
      titleStyle: styles.textDanger,
      disabled: isOffline,
      onSelected: () => setQuestion('remove'),
    });
  }

  const closeQuestion = () => setQuestion(undefined);

  return (
    <>
      <PopoverMenu
        headerText={name}
        isVisible={isOpen}
        onClose={onMenuClose}
        onItemSelected={onMenuClose}
        menuItems={menuItems}
        anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
        anchorRef={anchorRef}
        fromSidebarMediumScreen={false}
      />
      <ConfirmModal
        title={translate('groups.members.makeAdminTitle', {
          displayName: name,
        })}
        prompt={translate('groups.members.makeAdminPrompt')}
        confirmText={translate('groups.members.makeAdmin')}
        cancelText={translate('common.cancel')}
        isVisible={question === 'makeAdmin'}
        onConfirm={() => {
          closeQuestion();
          onSetAdmin(userID, true);
        }}
        onCancel={closeQuestion}
        shouldShowCancelButton
      />
      <ConfirmModal
        danger
        title={translate('groups.members.removeTitle', {displayName: name})}
        prompt={translate('groups.members.removePrompt')}
        confirmText={translate('groups.members.removeConfirm')}
        cancelText={translate('common.cancel')}
        isVisible={question === 'remove'}
        onConfirm={() => {
          closeQuestion();
          onRemove(userID);
        }}
        onCancel={closeQuestion}
        shouldShowCancelButton
      />
      <ConfirmModal
        danger
        title={translate('profileScreen.blockUserTitle')}
        // With the right to remove them, blocking does that too.
        prompt={[
          translate('profileScreen.blockUserPrompt'),
          canRemove ? translate('groups.members.blockAlsoRemoves') : '',
        ]
          .filter(text => text !== '')
          .join(' ')}
        confirmText={translate('groups.members.block')}
        cancelText={translate('common.cancel')}
        isVisible={question === 'block'}
        onConfirm={() => {
          closeQuestion();
          blockUser(userID);
        }}
        onCancel={closeQuestion}
        shouldShowCancelButton
      />
    </>
  );
}

GroupMemberActions.displayName = 'GroupMemberActions';

export default GroupMemberActions;
