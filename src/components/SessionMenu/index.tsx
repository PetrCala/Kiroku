import type {ReactNode} from 'react';
import React, {useRef, useState} from 'react';
import type {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  canPreviewRecap,
  isPreviewBuild,
} from '@components/MorningRecap/recapPreview';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import DeleteSessionCopyModal from '@components/SharedSession/DeleteSessionCopyModal';
import useEnvironment from '@hooks/useEnvironment';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import {
  isSessionPrivate,
  visibilityFromIsPrivate,
} from '@libs/SessionVisibility';
import {isSharedSession} from '@libs/SharedSessionUtils';
import * as DS from '@userActions/DrinkingSession';
import * as SessionDelete from '@userActions/SessionDelete';
import ERRORS from '@src/ERRORS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';
import SessionMenuHeader from './SessionMenuHeader';

type SessionMenuProps = {
  sessionId: DrinkingSessionId;

  /** The session it's about. Kept while the menu closes, so it doesn't empty. */
  session: DrinkingSession;

  isVisible: boolean;

  onClose: () => void;

  /** What to show above the rows instead of the session's name, day and units */
  header?: ReactNode;

  /** What else can be done to it here, above deleting it */
  extraItems?: PopoverMenuItem[];

  /** Whether it opens from the page where photos are added anyway */
  isOnSessionPage?: boolean;

  /** Called just before the session is deleted, to leave a page about it */
  onBeforeDelete?: () => void;
};

/**
 * What can be done to a finished session of the user's own, the same wherever
 * it's opened from: a row in a list of sessions, the session's page, a card in
 * the Home feed. A list has one menu for all of its rows.
 */
function SessionMenu({
  sessionId,
  session,
  isVisible,
  onClose,
  header,
  extraItems = [],
  isOnSessionPage = false,
  onBeforeDelete,
}: SessionMenuProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);
  const isPrivate = isSessionPrivate(session);
  // A shared session takes no photo changes yet. What the user deletes of one
  // is their own copy, and that takes the server's side of shared sessions.
  const isShared = isSharedSession(session);
  const canDelete = useSharedSessionsEnabled() || !isShared;
  const {environment} = useEnvironment();
  const [isDeleteConfirmVisible, setIsDeleteConfirmVisible] = useState(false);

  const addPhotosItem: PopoverMenuItem = {
    // The session's page is where photos are added.
    text: translate('sessionMenu.addPhotos'),
    icon: KirokuIcons.AddImage,
    iconFill: theme.icon,
    onSelected: () =>
      Navigation.navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId)),
  };
  const menuItems: PopoverMenuItem[] = [
    {
      text: translate('sessionMenu.edit'),
      icon: KirokuIcons.Edit,
      iconFill: theme.icon,
      onSelected: () => {
        DS.navigateToEditSessionScreen(sessionId, session).catch(
          (error: unknown) =>
            ErrorUtils.raiseAppError(ERRORS.SESSION.LOAD_FAILED, error),
        );
      },
    },
    ...(isOnSessionPage || isShared ? [] : [addPhotosItem]),
    {
      text: translate(
        isPrivate ? 'sessionMenu.showToFriends' : 'sessionMenu.makePrivate',
      ),
      description: isPrivate
        ? undefined
        : translate('sessionMenu.makePrivateDescription'),
      icon: KirokuIcons.Lock,
      iconFill: theme.icon,
      onSelected: () =>
        DS.updateSessionVisibility(
          sessionId,
          session,
          visibilityFromIsPrivate(!isPrivate),
        ),
    },
    ...extraItems,
  ];
  if (isPreviewBuild(environment) && canPreviewRecap(session)) {
    menuItems.push({
      text: translate('morningRecap.test'),
      icon: KirokuIcons.RotateLeft,
      iconFill: theme.icon,
      onSelected: () =>
        Navigation.navigate(ROUTES.RECAP_PREVIEW.getRoute(sessionId)),
    });
  }
  if (canDelete) {
    menuItems.push({
      text: translate('sessionMenu.delete'),
      icon: KirokuIcons.Delete,
      iconFill: theme.danger,
      titleStyle: styles.textDanger,
      onSelected: () => {
        if (isShared) {
          setIsDeleteConfirmVisible(true);
          return;
        }
        onBeforeDelete?.();
        SessionDelete.holdSessionDelete(sessionId, session);
      },
    });
  }

  return (
    <>
      <PopoverMenu
        isVisible={isVisible}
        onClose={onClose}
        onItemSelected={onClose}
        menuItems={menuItems}
        header={header ?? <SessionMenuHeader session={session} />}
        anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
        anchorRef={anchorRef}
        fromSidebarMediumScreen={false}
      />
      {isShared ? (
        <DeleteSessionCopyModal
          sessionId={sessionId}
          session={session}
          isVisible={isDeleteConfirmVisible}
          onClose={() => setIsDeleteConfirmVisible(false)}
          onBeforeDelete={onBeforeDelete}
        />
      ) : null}
    </>
  );
}

SessionMenu.displayName = 'SessionMenu';

export default SessionMenu;
export type {SessionMenuProps};
