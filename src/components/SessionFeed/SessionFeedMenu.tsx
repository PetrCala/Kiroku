import React, {useRef} from 'react';
import {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {
  isSessionPrivate,
  visibilityFromIsPrivate,
} from '@libs/SessionVisibility';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import ROUTES from '@src/ROUTES';
import type {Profile} from '@src/types/onyx';
import describeFeedItem from './describeFeedItem';

type SessionFeedMenuProps = {
  /** The session it's about. Kept while the menu closes, so it doesn't empty. */
  item: SessionFeedItem;

  /** The owner's profile */
  profile: Profile | undefined;

  isVisible: boolean;

  /** The feed's "now", so the day reads as it does on the card */
  now: number;

  onClose: () => void;
};

/**
 * What "..." on a feed card opens (docs/session-feed.md, 8.9). The feed has one
 * for all of its cards.
 */
function SessionFeedMenu({
  item,
  profile,
  isVisible,
  now,
  onClose,
}: SessionFeedMenuProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);
  const {ownerID, sessionId, session, isOwn} = item;
  const {ownerName, sessionName, day} = describeFeedItem(
    item,
    profile,
    now,
    translate,
  );

  const getOwnMenuItems = (): PopoverMenuItem[] => {
    const isPrivate = isSessionPrivate(session);
    return [
      {
        text: translate(
          isPrivate
            ? 'homeScreen.feed.menu.showToFriends'
            : 'homeScreen.feed.menu.makePrivate',
        ),
        description: isPrivate
          ? undefined
          : translate('homeScreen.feed.menu.makePrivateDescription'),
        icon: KirokuIcons.Lock,
        iconFill: theme.icon,
        onSelected: () =>
          DS.updateSessionVisibility(
            sessionId,
            session,
            visibilityFromIsPrivate(!isPrivate),
          ),
      },
      {
        text: translate('homeScreen.feed.menu.edit'),
        icon: KirokuIcons.Edit,
        iconFill: theme.icon,
        onSelected: () => {
          DS.navigateToEditSessionScreen(sessionId, session).catch(
            (error: unknown) =>
              ErrorUtils.raiseAppError(ERRORS.SESSION.LOAD_FAILED, error),
          );
        },
      },
      {
        // The session's page is where photos are added.
        text: translate('homeScreen.feed.menu.addPhotos'),
        icon: KirokuIcons.AddImage,
        iconFill: theme.icon,
        onSelected: () =>
          Navigation.navigate(
            ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId),
          ),
      },
    ];
  };

  const getFriendMenuItems = (): PopoverMenuItem[] => [
    {
      text: translate('homeScreen.feed.menu.openProfile', {
        displayName: ownerName,
      }),
      icon: KirokuIcons.Person,
      iconFill: theme.icon,
      onSelected: () => Navigation.navigate(ROUTES.PROFILE.getRoute(ownerID)),
    },
    {
      // Reports the person for now: the server can't be told which session.
      text: translate('homeScreen.feed.menu.report'),
      icon: KirokuIcons.Info,
      iconFill: theme.icon,
      onSelected: () =>
        Navigation.navigate(ROUTES.PROFILE_REPORT_USER.getRoute(ownerID)),
    },
  ];

  return (
    <PopoverMenu
      isVisible={isVisible}
      onClose={onClose}
      onItemSelected={onClose}
      menuItems={isOwn ? getOwnMenuItems() : getFriendMenuItems()}
      header={
        <View
          style={styles.sessionFeedMenuHeader}
          testID="session-feed-menu-header">
          <ProfileImage
            photoUrl={profile?.photo_url}
            style={styles.avatarSmall}
          />
          <Text style={[styles.mutedTextLabel, styles.flex1]} numberOfLines={1}>
            <Text style={[styles.textLabel, styles.textStrong]}>
              {ownerName}
            </Text>
            {` · ${sessionName}, ${day.toLocaleLowerCase()}`}
          </Text>
        </View>
      }
      anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
      anchorRef={anchorRef}
      fromSidebarMediumScreen={false}
    />
  );
}

SessionFeedMenu.displayName = 'SessionFeedMenu';

export default SessionFeedMenu;
