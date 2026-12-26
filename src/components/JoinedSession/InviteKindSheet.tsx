import React, {useRef} from 'react';
import type {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId} from '@src/types/onyx';

type InviteKindSheetProps = {
  /** The user's live session, which is neither shared nor joined with anybody */
  sessionId: DrinkingSessionId;

  isVisible: boolean;

  onClose: () => void;
};

/**
 * Asks which kind of a session together the user wants, while both can be tried
 * (docs/joined-sessions.md, 9): everybody in a session of their own, or
 * all in this one. Once one of them is picked this file goes, and its caller
 * opens that one's invite screen.
 */
function InviteKindSheet({
  sessionId,
  isVisible,
  onClose,
}: InviteKindSheetProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);

  const menuItems: PopoverMenuItem[] = [
    {
      text: translate('joinedSession.kind.joined'),
      description: translate('joinedSession.kind.joinedDescription'),
      numberOfLinesDescription: 3,
      icon: KirokuIcons.Users,
      iconFill: theme.icon,
      onSelected: () =>
        Navigation.navigate(
          ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(sessionId),
        ),
    },
    {
      text: translate('joinedSession.kind.shared'),
      description: translate('joinedSession.kind.sharedDescription'),
      numberOfLinesDescription: 3,
      icon: KirokuIcons.Crown,
      iconFill: theme.icon,
      onSelected: () =>
        Navigation.navigate(ROUTES.DRINKING_SESSION_INVITE.getRoute(sessionId)),
    },
  ];

  return (
    <PopoverMenu
      headerText={translate('joinedSession.kind.title')}
      isVisible={isVisible}
      onClose={onClose}
      onItemSelected={onClose}
      menuItems={menuItems}
      anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
      anchorRef={anchorRef}
      fromSidebarMediumScreen={false}
    />
  );
}

InviteKindSheet.displayName = 'InviteKindSheet';

export default InviteKindSheet;
