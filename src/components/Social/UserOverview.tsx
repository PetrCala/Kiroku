import {StyleSheet, View} from 'react-native';
import Button from '@components/Button';
import ProfileImage from '@components/ProfileImage';
import {SupporterBadgeForUser} from '@components/SupporterBadge';
import type {DrinksToUnits, Profile, UserStatus} from '@src/types/onyx';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import DrinkData from '@libs/DrinkData';
import {getSessionAge, isFriendLive} from '@libs/FriendListUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import type {Timezone} from '@src/types/onyx/UserData';
import Text from '@components/Text';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import useTheme from '@hooks/useTheme';
import useLocalize from '@hooks/useLocalize';
import type IconAsset from '@src/types/utils/IconAsset';

/** Size of the icon that leads a status line. */
const STATUS_ICON_SIZE = 14;

const localStyles = StyleSheet.create({
  // A 52 pt photo in a 72 pt row. `minHeight`, so larger system text grows the
  // row instead of clipping the status line.
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 14,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
});

type UserOverviewProps = {
  userID: string;
  profileData: Profile;
  userStatusData: UserStatus;
  /** This friend's own drink-to-unit factors, never the reader's, so a live
   *  session adds up to the number the friend sees. Without them the line
   *  leaves the units out. */
  drinksToUnits?: DrinksToUnits;
  timezone?: Timezone;
  /** The friend hid their drinking data, so `userStatusData` is empty and
   *  carries no session/presence info. Show a neutral "Private" marker instead
   *  of any activity status. */
  isPrivate?: boolean;
  /** Called with this user once the friend's photo has loaded or failed to
   *  (see `ProfileImage`'s `onSettled`). */
  onAvatarSettled?: (userID: string) => void;
  /** The name of the live session this friend invited the reader to. With it
   *  the status line says so and the row carries a Join button. */
  inviteSessionName?: string;
  /** Opens the invite this friend sent. Needed with `inviteSessionName`. */
  onJoinPress?: () => void;
};

type StatusLine = {
  text: string;
  icon?: IconAsset;
  /** A status about something happening now reads a step stronger. */
  isActive?: boolean;
};

/**
 * One friend in the Friends tab's list: the photo, the name, and under it one
 * line about their drinking (in a session, the last one, private, none yet).
 * A friend who invited the reader to their live session shows the invite and
 * a Join button instead.
 */
function UserOverview({
  userID,
  profileData,
  userStatusData,
  drinksToUnits,
  timezone,
  isPrivate = false,
  onAvatarSettled,
  inviteSessionName,
  onJoinPress,
}: UserOverviewProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const {latest_session: latestSession} = userStatusData;
  const hasInvite = !!inviteSessionName && !!onJoinPress;

  // One line, four mutually exclusive states. A hidden friend (`isPrivate`)
  // has no `user_status`: say "Private", never "No sessions yet", which would
  // misrepresent a hidden history as an empty one.
  function getStatusLine(): StatusLine {
    if (hasInvite) {
      return {
        text: translate('userOverview.invitedYouTo', {
          sessionName: inviteSessionName,
        }),
        icon: KirokuIcons.Users,
        isActive: true,
      };
    }
    if (isPrivate) {
      return {text: translate('userOverview.private'), icon: KirokuIcons.Lock};
    }
    if (latestSession && isFriendLive(userStatusData)) {
      // The time shows in the reader's timezone.
      const startTime = DateUtils.getLocalizedTime(
        latestSession.start_time,
        timezone?.selected,
      );
      // Only the session that is running, by the friend's own factors.
      const unitCount = DSUtils.calculateTotalUnits(
        latestSession,
        drinksToUnits,
        true,
      );
      const mostCommonDrink =
        DSUtils.determineSessionMostCommonDrink(latestSession);
      return {
        text:
          unitCount > 0
            ? translate('userOverview.inSessionSinceWithUnits', {
                startTime,
                unitCount,
              })
            : translate('userOverview.inSessionSince', {startTime}),
        icon: DrinkData.find(drink => drink.key === mostCommonDrink)?.icon,
        isActive: true,
      };
    }
    const endTime = latestSession?.end_time;
    if (endTime) {
      return {
        text: translate('userOverview.lastSessionAgo', {
          age: getSessionAge(endTime, preferredLocale),
        }),
      };
    }
    return {text: translate('userOverview.noSessionsYet')};
  }

  const status = getStatusLine();
  const statusColor = status.isActive ? theme.textSupporting : theme.icon;

  return (
    <View key={`${userID}-container`} style={localStyles.row}>
      <ProfileImage
        key={`${userID}-profile-icon`}
        photoUrl={profileData.photo_url}
        style={styles.avatarMedium}
        onSettled={onAvatarSettled ? () => onAvatarSettled(userID) : undefined}
      />
      <View style={localStyles.text}>
        <View style={localStyles.nameLine}>
          <Text
            key={`${userID}-nickname`}
            style={[styles.headerText, styles.flexShrink1]}
            numberOfLines={1}
            ellipsizeMode="tail">
            {profileData.display_name}
          </Text>
          <SupporterBadgeForUser userID={userID} size="small" />
        </View>
        <View style={localStyles.statusLine}>
          {!!status.icon && (
            <Icon
              src={status.icon}
              width={STATUS_ICON_SIZE}
              height={STATUS_ICON_SIZE}
              fill={statusColor}
            />
          )}
          <Text
            key={`${userID}-status`}
            style={[
              styles.textLabelSupporting,
              styles.flexShrink1,
              {color: statusColor},
            ]}
            numberOfLines={1}>
            {status.text}
          </Text>
        </View>
      </View>
      {hasInvite && (
        <Button
          success
          small
          text={translate('sharedSessionInvites.homeCard.join')}
          accessibilityLabel={translate(
            'sharedSessionInvites.homeCard.joinA11y',
            {sessionName: inviteSessionName},
          )}
          onPress={onJoinPress}
          testID={`friend-invite-join-${userID}`}
        />
      )}
    </View>
  );
}

export {localStyles as userOverviewStyles};
export default UserOverview;
