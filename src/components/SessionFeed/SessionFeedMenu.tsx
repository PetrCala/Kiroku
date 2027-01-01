import React, {useRef, useState} from 'react';
import {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import LeaveJoinedSessionModal from '@components/JoinedSession/LeaveJoinedSessionModal';
import ProfileImage from '@components/ProfileImage';
import SessionMenu from '@components/SessionMenu';
import Text from '@components/Text';
import useDayStartHour from '@hooks/useDayStartHour';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import useWindowDimensions from '@hooks/useWindowDimensions';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ROUTES from '@src/ROUTES';
import type {Preferences, Profile} from '@src/types/onyx';
import describeFeedItem from './describeFeedItem';

type SessionFeedMenuProps = {
  /** The session it's about. Kept while the menu closes, so it doesn't empty. */
  item: SessionFeedItem;

  /** The owner's profile */
  profile: Profile | undefined;

  /** The owner's preferences, as on the card */
  preferences: Preferences | undefined;

  isVisible: boolean;

  /** Whether it opens from a joint card, where the user can also leave */
  isOnJoinedCard?: boolean;

  /** Whether it opens on the owner's profile, which it then doesn't offer */
  isOnProfile?: boolean;

  onClose: () => void;
};

/**
 * What "..." on a feed card opens (docs/session-feed.md, 8.9). The feed has one
 * for all of its cards. On the user's own it's the menu a session has
 * everywhere, with the card's title row on top. From a card with several people
 * it's about the user's session on it, and that can be taken out of the others.
 */
function SessionFeedMenu({
  item,
  profile,
  preferences,
  isVisible,
  isOnJoinedCard = false,
  isOnProfile = false,
  onClose,
}: SessionFeedMenuProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const today = useToday();
  const dayStartHour = useDayStartHour(preferences);
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);
  const [isLeaveVisible, setIsLeaveVisible] = useState(false);
  const {ownerID, sessionId, session, isOwn} = item;
  const {ownerName, sessionName, day} = describeFeedItem(
    item,
    profile,
    dayStartHour,
    today,
    translate,
  );

  const getFriendMenuItems = (): PopoverMenuItem[] => [
    ...(isOnProfile
      ? []
      : [
          {
            text: translate('homeScreen.feed.menu.openProfile', {
              displayName: ownerName,
            }),
            icon: KirokuIcons.Person,
            iconFill: theme.icon,
            onSelected: () =>
              Navigation.navigate(ROUTES.PROFILE.getRoute(ownerID)),
          },
        ]),
    {
      text: translate('homeScreen.feed.menu.report'),
      icon: KirokuIcons.Info,
      iconFill: theme.icon,
      onSelected: () =>
        Navigation.navigate(
          ROUTES.PROFILE_REPORT_USER.getRoute(ownerID, undefined, sessionId),
        ),
    },
  ];

  const header = (
    <View
      style={styles.sessionFeedMenuHeader}
      testID="session-feed-menu-header">
      <ProfileImage photoUrl={profile?.photo_url} style={styles.avatarSmall} />
      <Text style={[styles.mutedTextLabel, styles.flex1]} numberOfLines={1}>
        <Text style={[styles.textLabel, styles.textStrong]}>{ownerName}</Text>
        {` · ${sessionName}, ${day.toLocaleLowerCase()}`}
      </Text>
    </View>
  );

  if (isOwn) {
    return (
      <>
        <SessionMenu
          sessionId={sessionId}
          session={session}
          isVisible={isVisible}
          onClose={onClose}
          header={header}
          extraItems={
            isOnJoinedCard
              ? [
                  {
                    text: translate('joinedSessionPage.leave'),
                    description: translate(
                      'joinedSessionPage.leaveDescription',
                    ),
                    icon: KirokuIcons.Exit,
                    iconFill: theme.icon,
                    onSelected: () => setIsLeaveVisible(true),
                  },
                ]
              : undefined
          }
        />
        {!!isOnJoinedCard && (
          <LeaveJoinedSessionModal
            sessionId={sessionId}
            isVisible={isLeaveVisible}
            onClose={() => setIsLeaveVisible(false)}
          />
        )}
      </>
    );
  }

  return (
    <PopoverMenu
      isVisible={isVisible}
      onClose={onClose}
      onItemSelected={onClose}
      menuItems={getFriendMenuItems()}
      header={header}
      anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
      anchorRef={anchorRef}
      fromSidebarMediumScreen={false}
    />
  );
}

SessionFeedMenu.displayName = 'SessionFeedMenu';

export default SessionFeedMenu;
