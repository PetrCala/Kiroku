import type {ParamListBase} from '@react-navigation/routers';
import type {StackNavigationOptions} from '@react-navigation/stack';
import {createStackNavigator} from '@react-navigation/stack';
import React from 'react';
import {isLabAvailable} from '@libs/Plus/lab';
import type {ThemeStyles} from '@styles/index';
import type {Screen} from '@src/SCREENS';
import SCREENS from '@src/SCREENS';
import type {
  DayOverviewNavigatorParamList,
  DrinkingSessionNavigatorParamList,
  ProfileNavigatorParamList,
  GroupNavigatorParamList,
  SessionsCalendarNavigatorParamList,
  SettingsNavigatorParamList,
  NotificationCenterNavigatorParamList,
  SocialNavigatorParamList,
} from '@navigation/types';
import type ReactComponentModule from '@src/types/utils/ReactComponentModule';
import useModalScreenOptions from './useModalScreenOptions';

type ScreenEntry =
  | (() => React.ComponentType)
  | {
      getComponent: () => React.ComponentType;
      options?: StackNavigationOptions;
    };

type Screens = Partial<Record<Screen, ScreenEntry>>;

function resolveScreenEntry(entry: ScreenEntry): {
  getComponent: () => React.ComponentType;
  options?: StackNavigationOptions;
} {
  return typeof entry === 'function' ? {getComponent: entry} : entry;
}

/**
 * Create a modal stack navigator with an array of sub-screens.
 *
 * @param screens key/value pairs where the key is the name of the screen and the value is either a function that returns the lazy-loaded component, or an object with `getComponent` and per-screen `options`
 * @param getScreenOptions optional function that returns the screen options, override the default options
 */
function createModalStackNavigator<TStackParams extends ParamListBase>(
  screens: Screens,
  getScreenOptions?: (styles: ThemeStyles) => StackNavigationOptions,
): React.ComponentType {
  const ModalStackNavigator = createStackNavigator<TStackParams>();

  function ModalStack() {
    const screenOptions = useModalScreenOptions(getScreenOptions);

    return (
      <ModalStackNavigator.Navigator screenOptions={screenOptions}>
        {Object.keys(screens as Required<Screens>).map(name => {
          const entry = resolveScreenEntry(
            (screens as Required<Screens>)[name as Screen],
          );
          return (
            <ModalStackNavigator.Screen
              key={name}
              name={name}
              getComponent={entry.getComponent}
              options={entry.options}
            />
          );
        })}
      </ModalStackNavigator.Navigator>
    );
  }

  ModalStack.displayName = 'ModalStack';

  return ModalStack;
}

const DayOverviewModalStackNavigator =
  createModalStackNavigator<DayOverviewNavigatorParamList>({
    [SCREENS.DAY_OVERVIEW.ROOT]: {
      getComponent: () =>
        require<ReactComponentModule>('@screens/DayOverview/DayOverviewScreen')
          .default,
      // There's nothing to go back to in this stack, and the lists in it have a
      // swipe-back of their own (SwipeBackGestureDetector), which this one would
      // race on iOS.
      options: {gestureEnabled: false},
    },
  });

const DrinkingSessionModalStackNavigator =
  createModalStackNavigator<DrinkingSessionNavigatorParamList>({
    [SCREENS.DRINKING_SESSION.ROOT]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/DrinkingSessionScreen')
        .default,
    [SCREENS.DRINKING_SESSION.LIVE]: {
      getComponent: () =>
        require<ReactComponentModule>('@screens/DrinkingSession/LiveSessionScreen')
          .default,
      options: {gestureEnabled: false},
    },
    [SCREENS.DRINKING_SESSION.EDIT]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/EditSessionScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SESSION_DATE_SCREEN]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionDateScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SESSION_NAME_SCREEN]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionNameScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SESSION_NOTE_SCREEN]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionNoteScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SESSION_CAPTION_SCREEN]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionCaptionScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SESSION_TIMES_SCREEN]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionTimesScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SESSION_TIMEZONE_SCREEN]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionTimezoneScreen')
        .default,
    [SCREENS.DRINKING_SESSION.SUMMARY]: () =>
      require<ReactComponentModule>('@screens/DrinkingSession/SessionSummaryScreen')
        .default,
    [SCREENS.DRINKING_SESSION.JOINED]: () =>
      require<ReactComponentModule>('@screens/JoinedSession/JoinedSessionScreen')
        .default,
    [SCREENS.DRINKING_SESSION.JOINED_INVITE]: () =>
      require<ReactComponentModule>('@screens/JoinedSession/JoinedInviteScreen')
        .default,
    [SCREENS.DRINKING_SESSION.JOINED_INVITE_FRIENDS]: () =>
      require<ReactComponentModule>('@screens/JoinedSession/JoinedInviteFriendsScreen')
        .default,
    [SCREENS.DRINKING_SESSION.INVITE]: () =>
      require<ReactComponentModule>('@screens/SharedSession/SessionInviteScreen')
        .default,
    [SCREENS.DRINKING_SESSION.INVITE_FRIENDS]: () =>
      require<ReactComponentModule>('@screens/SharedSession/SessionInviteFriendsScreen')
        .default,
    [SCREENS.DRINKING_SESSION.MEMBERS]: () =>
      require<ReactComponentModule>('@screens/SharedSession/SessionMembersScreen')
        .default,
    [SCREENS.DRINKING_SESSION.CLAIM]: () =>
      require<ReactComponentModule>('@screens/SharedSession/ClaimDrinksScreen')
        .default,
  });

// The Settings root lives in the bottom tab navigator; this RHP stack holds
// only the drill-down sub-screens reached from the Settings tab.
const SettingsModalStackNavigator =
  createModalStackNavigator<SettingsNavigatorParamList>({
    [SCREENS.SETTINGS.ACCOUNT.ROOT]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/AccountScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.USER_NAME]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/UserNameScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.DISPLAY_NAME]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/DisplayNameScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.EMAIL]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/EmailScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.PASSWORD]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/PasswordScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.CONNECTED_ACCOUNTS]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/ConnectedAccountsScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.TIMEZONE]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/TimezoneInitialScreen')
        .default,
    [SCREENS.SETTINGS.ACCOUNT.TIMEZONE_SELECT]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/TimezoneSelectScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.ROOT]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/PreferencesScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.LANGUAGE]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/LanguageScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.THEME]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/ThemeScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.FIRST_DAY_OF_WEEK]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/FirstDayOfWeekScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.UNITS_TO_COLORS]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/UnitsToColorsScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.DRINKS_TO_UNITS]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/DrinksToUnitsScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.USUAL_DRINKS]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/UsualDrinksScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.COLOR_PALETTE]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/ColorPaletteScreen')
        .default,
    [SCREENS.SETTINGS.PREFERENCES.COLOR_PALETTE_CUSTOM]: () =>
      require<ReactComponentModule>('@screens/Settings/Preferences/CustomColorPaletteScreen')
        .default,
    [SCREENS.SETTINGS.NOTIFICATIONS]: () =>
      require<ReactComponentModule>('@screens/Settings/NotificationsScreen')
        .default,
    [SCREENS.SETTINGS.PRIVACY.ROOT]: () =>
      require<ReactComponentModule>('@screens/Settings/Privacy/PrivacyScreen')
        .default,
    [SCREENS.SETTINGS.PRIVACY.BLOCKED_USERS]: () =>
      require<ReactComponentModule>('@screens/Settings/Privacy/BlockedUsersScreen')
        .default,
    [SCREENS.SETTINGS.PRIVACY.NEARBY_FRIENDS]: () =>
      require<ReactComponentModule>('@screens/Settings/Privacy/NearbyFriendsScreen')
        .default,
    [SCREENS.SETTINGS.PRIVACY.LOCATION_HISTORY]: () =>
      require<ReactComponentModule>('@screens/Settings/Privacy/LocationHistoryScreen')
        .default,
    [SCREENS.SETTINGS.ADMIN.ROOT]: () =>
      require<ReactComponentModule>('@screens/Settings/Admin/AdminScreen')
        .default,
    [SCREENS.SETTINGS.ADMIN.FEEDBACK]: () =>
      require<ReactComponentModule>('@screens/Settings/Admin/SeeFeedbackScreen')
        .default,
    [SCREENS.SETTINGS.ADMIN.BUGS]: () =>
      require<ReactComponentModule>('@screens/Settings/Admin/SeeBugsScreen')
        .default,
    [SCREENS.SETTINGS.APP_SHARE]: () =>
      require<ReactComponentModule>('@screens/Settings/AppShareScreen').default,
    [SCREENS.SETTINGS.SUPPORT]: () =>
      require<ReactComponentModule>('@screens/Settings/SupportKirokuScreen')
        .default,
    [SCREENS.SETTINGS.PLUS]: () =>
      require<ReactComponentModule>('@screens/Settings/Plus/PlusScreen')
        .default,
    // Not there at all in production.
    ...(isLabAvailable()
      ? {
          [SCREENS.SETTINGS.PLUS_LAB]: () =>
            require<ReactComponentModule>('@screens/Settings/Plus/PlusLabScreen')
              .default,
        }
      : {}),
    [SCREENS.SETTINGS.HELP]: () =>
      require<ReactComponentModule>('@screens/Settings/HelpScreen').default,
    [SCREENS.SETTINGS.MANAGE_SUBSCRIPTION]: () =>
      require<ReactComponentModule>('@screens/Settings/ManageSubscriptionScreen')
        .default,
    [SCREENS.SETTINGS.TERMS_OF_SERVICE]: () =>
      require<ReactComponentModule>('@screens/Settings/TermsOfServiceScreen')
        .default,
    [SCREENS.SETTINGS.PRIVACY_POLICY]: () =>
      require<ReactComponentModule>('@screens/Settings/PrivacyPolicyScreen')
        .default,
    [SCREENS.SETTINGS.SUBSCRIPTION_TERMS]: () =>
      require<ReactComponentModule>('@screens/Settings/SubscriptionTermsScreen')
        .default,
    [SCREENS.SETTINGS.REPORT_BUG]: () =>
      require<ReactComponentModule>('@screens/Settings/ReportBugScreen')
        .default,
    [SCREENS.SETTINGS.FEEDBACK]: () =>
      require<ReactComponentModule>('@screens/Settings/FeedbackScreen').default,
    [SCREENS.SETTINGS.ABOUT]: () =>
      require<ReactComponentModule>('@screens/Settings/AboutScreen').default,
    [SCREENS.SETTINGS.WHATS_NEW]: () =>
      require<ReactComponentModule>('@screens/Settings/ReleaseNotesScreen')
        .default,
    [SCREENS.SETTINGS.MANAGE_ACCOUNT]: () =>
      require<ReactComponentModule>('@screens/Settings/Account/ManageAccountScreen')
        .default,
    [SCREENS.SETTINGS.DELETE]: () =>
      require<ReactComponentModule>('@screens/Settings/DeleteAccountScreen')
        .default,
  });

const ProfileModalStackNavigator =
  createModalStackNavigator<ProfileNavigatorParamList>({
    [SCREENS.PROFILE.ROOT]: () =>
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      require('@screens/Profile/ProfileScreen').default as React.ComponentType,
    [SCREENS.PROFILE.FRIENDS_FRIENDS]: () =>
      require<ReactComponentModule>('@screens/Profile/FriendsFriendsScreen')
        .default,
    [SCREENS.PROFILE.REPORT_USER]: () =>
      require<ReactComponentModule>('@screens/Profile/ReportUserScreen')
        .default,
  });

const SessionsCalendarModalStackNavigator =
  createModalStackNavigator<SessionsCalendarNavigatorParamList>({
    [SCREENS.SESSIONS_CALENDAR.FULLSCREEN]: {
      getComponent: () =>
        require<ReactComponentModule>('@screens/SessionsCalendar/SessionsCalendarScreen')
          .default,
      // The screen owns a horizontal swipe-back gesture (see
      // SessionsCalendarWeekListView). Disable the stack's own swipe-back so
      // the two don't race on iOS — our gesture works on both platforms.
      options: {gestureEnabled: false},
    },
  });

// The Social root lives in the bottom tab navigator; this RHP stack holds only
// the drill-down sub-screens reached from the Friends tab.
const SocialModalStackNavigator =
  createModalStackNavigator<SocialNavigatorParamList>({
    [SCREENS.SOCIAL.FRIEND_LIST]: () =>
      require<ReactComponentModule>('@screens/Social/FriendListScreen').default,
    [SCREENS.SOCIAL.FRIEND_REQUESTS]: () =>
      require<ReactComponentModule>('@screens/Social/FriendRequestScreen')
        .default,
    [SCREENS.SOCIAL.ADD_FRIENDS]: () =>
      require<ReactComponentModule>('@screens/Social/AddFriendsScreen').default,
  });

const NotificationCenterModalStackNavigator =
  createModalStackNavigator<NotificationCenterNavigatorParamList>({
    [SCREENS.NOTIFICATION_CENTER.ROOT]: () =>
      require<ReactComponentModule>('@screens/NotificationCenterScreen')
        .default,
  });

const GroupModalStackNavigator =
  createModalStackNavigator<GroupNavigatorParamList>({
    [SCREENS.GROUP.CREATE]: () =>
      require<ReactComponentModule>('@screens/Groups/CreateGroupScreen')
        .default,
    [SCREENS.GROUP.ROOT]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupScreen').default,
    [SCREENS.GROUP.MONTH]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupMonthScreen').default,
    [SCREENS.GROUP.MEMBERS]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupMembersScreen')
        .default,
    [SCREENS.GROUP.INVITE]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupInviteScreen')
        .default,
    [SCREENS.GROUP.INVITE_FRIENDS]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupInviteFriendsScreen')
        .default,
    [SCREENS.GROUP.SETTINGS]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupSettingsScreen')
        .default,
    [SCREENS.GROUP.EDIT]: () =>
      require<ReactComponentModule>('@screens/Groups/EditGroupScreen').default,
    [SCREENS.GROUP.HAND_OVER]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupHandOverScreen')
        .default,
    [SCREENS.GROUP.START_SESSION]: () =>
      require<ReactComponentModule>('@screens/Groups/GroupStartSessionScreen')
        .default,
    [SCREENS.GROUP.REPORT]: () =>
      require<ReactComponentModule>('@screens/Groups/ReportGroupScreen')
        .default,
  });

export {
  DayOverviewModalStackNavigator,
  DrinkingSessionModalStackNavigator,
  NotificationCenterModalStackNavigator,
  GroupModalStackNavigator,
  ProfileModalStackNavigator,
  SessionsCalendarModalStackNavigator,
  SettingsModalStackNavigator,
  SocialModalStackNavigator,
};
