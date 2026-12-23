import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useGroupSessionStart from '@hooks/useGroupSessionStart';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupStartKind} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {TranslationPaths} from '@src/languages/types';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';

const START_TEXT_PATHS: Record<GroupStartKind, TranslationPaths> = {
  start: 'groups.page.startSession',
  bring: 'groups.page.bringIn',
  open: 'groups.page.openYours',
};

type GroupStartButtonProps = {
  groupID: GroupID;
  isOffline: boolean;

  /** Whether it's what most people come here for, so it's yellow */
  isPrimary: boolean;
};

/**
 * The button that starts a session with the group (docs/groups.md, 4.8). What it
 * says and does goes by the session the user is in: without one it opens the
 * sheet that starts one, with their own it brings the group into it, and
 * somebody else's it opens.
 */
function GroupStartButton({
  groupID,
  isOffline,
  isPrimary,
}: GroupStartButtonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {kind, submit} = useGroupSessionStart(groupID);

  const onPress = () => {
    if (kind === 'open') {
      submit([]);
      return;
    }
    Navigation.navigate(ROUTES.GROUP_START_SESSION.getRoute(groupID));
  };

  return (
    <Button
      success={isPrimary}
      large
      text={translate(START_TEXT_PATHS[kind])}
      onPress={onPress}
      // Only bringing the group into a session that's on needs the server
      // before anything happens.
      isDisabled={kind === 'bring' && isOffline}
      style={styles.flex1}
      innerStyles={styles.groupPageButton}
      testID="group-start-session"
    />
  );
}

type GroupActionButtonsProps = {
  groupID: GroupID;

  /** Whether the user may invite people */
  canInvite: boolean;
  isOffline: boolean;

  /** Whether a session is on: joining it is likelier than starting another */
  hasSessionOn: boolean;

  /** Whether the user is in a session that's on here. Its card opens it */
  isInSession: boolean;

  /** Whether the user is the only one in the group */
  isAlone: boolean;
};

/**
 * What to do on a group's page: start a session, and invite people. One of them
 * is yellow at most: starting, but not while a session is on, and as long as
 * nobody else is here, inviting. Somebody in a session that's on the page has
 * its card to open it, so for them only inviting is left.
 */
function GroupActionButtons({
  groupID,
  canInvite,
  isOffline,
  hasSessionOn,
  isInSession,
  isAlone,
}: GroupActionButtonsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const areSessionsEnabled = useGroupSessionsEnabled();
  const isInvitePrimary = isAlone && canInvite;
  const isStartShown = areSessionsEnabled && !isInSession;

  if (!isStartShown && !canInvite) {
    return null;
  }
  return (
    <View style={[styles.ph4, styles.pb2, styles.gap3]}>
      {isAlone ? (
        <Text style={styles.mutedTextLabel} testID="group-only-you">
          {translate('groups.page.onlyYou')}
        </Text>
      ) : null}
      <View style={[styles.flexRow, styles.gap2]}>
        {isStartShown ? (
          <GroupStartButton
            groupID={groupID}
            isOffline={isOffline}
            isPrimary={!hasSessionOn && !isInvitePrimary}
          />
        ) : null}
        {canInvite ? (
          <Button
            success={isInvitePrimary}
            large
            text={translate('groups.page.invite')}
            accessibilityLabel={translate('groups.page.inviteA11y')}
            onPress={() =>
              Navigation.navigate(ROUTES.GROUP_INVITE.getRoute(groupID))
            }
            isDisabled={isOffline}
            // Alone in the row it takes all of it.
            style={!isStartShown && styles.flex1}
            innerStyles={styles.groupPageButton}
            testID="group-invite"
          />
        ) : null}
      </View>
    </View>
  );
}

GroupActionButtons.displayName = 'GroupActionButtons';

export default GroupActionButtons;
export {GroupStartButton};
