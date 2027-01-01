/**
 * This is a file containing constants for all of the screen names. In most cases, we should use the routes for
 * navigation. But there are situations where we may need to access screen names directly.
 */
import type DeepValueOf from './types/utils/DeepValueOf';

const SCREENS = {
  HOME: 'Home',
  NOT_FOUND: 'not-found',
  // Public screens
  INITIAL: 'Initial',
  AUTH: 'Auth',
  FORGOT_PASSWORD: 'ForgotPassword',
  FORCE_UPDATE: 'ForceUpdate',
  // Shared by the public and signed-in root stacks
  ADD_FRIEND: 'AddFriend',
  // Shared sessions (Sessions v2 W6a). The join link target is in both root
  // stacks like ADD_FRIEND; the other two are signed-in root screens.
  SHARED_SESSION_JOIN: 'SharedSessionJoin',
  SHARED_SESSION_JOIN_CODE: 'SharedSessionJoinCode',
  SHARED_SESSION_INVITE_ACCEPT: 'SharedSessionInviteAccept',
  NEARBY_MATCH: 'NearbyMatch',
  // The same for joined sessions (docs/joined-sessions.md).
  JOINED_SESSION_INVITE_ACCEPT: 'JoinedSessionInviteAccept',
  // Groups (docs/groups.md): one screen for a group's link, in both root
  // stacks, and for an invite to it, signed in only.
  GROUP_JOIN: 'GroupJoin',
  GROUP_INVITED: 'GroupInvited',
  // The morning recap, over whatever the user was looking at, and the same on
  // any session, saving nothing.
  RECAP: 'Recap',
  RECAP_PREVIEW: 'RecapPreview',

  ONBOARDING: {
    TERMS: 'Onboarding_Terms',
    DISPLAY_NAME: 'Onboarding_DisplayName',
    USUAL_DRINKS: 'Onboarding_UsualDrinks',
  },

  RIGHT_MODAL: {
    DRINKING_SESSION: 'DrinkingSession',
    SETTINGS: 'Settings',
    PROFILE: 'Profile',
    SOCIAL: 'Social',
    NOTIFICATION_CENTER: 'NotificationCenter',
    GROUP: 'Group',
  },

  DAY_OVERVIEW: {
    ROOT: 'DayOverview_Root',
  },

  DRINKING_SESSION: {
    ROOT: 'DrinkingSession_Root',
    LIVE: 'DrinkingSession_Live',
    EDIT: 'DrinkingSession_Edit',
    SESSION_DATE_SCREEN: 'DrinkingSession_SessionDateScreen',
    SESSION_NAME_SCREEN: 'DrinkingSession_SessionNameScreen',
    SESSION_NOTE_SCREEN: 'DrinkingSession_SessionNoteScreen',
    SESSION_CAPTION_SCREEN: 'DrinkingSession_SessionCaptionScreen',
    SESSION_TIMES_SCREEN: 'DrinkingSession_SessionTimesScreen',
    SESSION_TIMEZONE_SCREEN: 'DrinkingSession_SessionTimezoneScreen',
    SUMMARY: 'DrinkingSession_Summary',
    JOINED: 'DrinkingSession_Joined',
    JOINED_INVITE: 'DrinkingSession_JoinedInvite',
    JOINED_INVITE_FRIENDS: 'DrinkingSession_JoinedInviteFriends',
    INVITE: 'DrinkingSession_Invite',
    INVITE_FRIENDS: 'DrinkingSession_InviteFriends',
    MEMBERS: 'DrinkingSession_Members',
    CLAIM: 'DrinkingSession_Claim',
  },

  SETTINGS: {
    ROOT: 'Settings_Root',
    APP_SHARE: 'Settings_AppShare',

    ACCOUNT: {
      ROOT: 'Settings_Account',
      USER_NAME: 'Settings_UserName',
      DISPLAY_NAME: 'Settings_DisplayName',
      EMAIL: 'Settings_Email',
      PASSWORD: 'Settings_Password',
      CONNECTED_ACCOUNTS: 'Settings_ConnectedAccounts',
      TIMEZONE: 'Settings_Timezone',
      TIMEZONE_SELECT: 'Settings_Timezone_Select',
      // ...
    },

    PREFERENCES: {
      ROOT: 'Settings_Preferences',
      LANGUAGE: 'Settings_Preferences_Language',
      THEME: 'Settings_Preferences_Theme',
      FIRST_DAY_OF_WEEK: 'Settings_Preferences_FirstDayOfWeek',
      UNITS_TO_COLORS: 'Settings_Preferences_UnitsToColors',
      DRINKS_TO_UNITS: 'Settings_Preferences_DrinksToUnits',
      USUAL_DRINKS: 'Settings_Preferences_UsualDrinks',
      COLOR_PALETTE: 'Settings_Preferences_ColorPalette',
      COLOR_PALETTE_CUSTOM: 'Settings_Preferences_ColorPalette_Custom',
    },

    NOTIFICATIONS: 'Settings_Notifications',

    PRIVACY: {
      ROOT: 'Settings_Privacy',
      BLOCKED_USERS: 'Settings_Privacy_BlockedUsers',
      NEARBY_FRIENDS: 'Settings_Privacy_NearbyFriends',
      LOCATION_HISTORY: 'Settings_Privacy_LocationHistory',
    },

    ADMIN: {
      ROOT: 'Settings_Admin',
      FEEDBACK: 'Settings_Admin_Feedback',
      BUGS: 'Settings_Admin_Bugs',
    },

    ABOUT: 'Settings_About',
    WHATS_NEW: 'Settings_WhatsNew',
    SUPPORT: 'Settings_Support',
    PLUS: 'Settings_Plus',
    PLUS_LAB: 'Settings_PlusLab',
    HELP: 'Settings_Help',
    MANAGE_SUBSCRIPTION: 'Settings_ManageSubscription',
    TERMS_OF_SERVICE: 'Settings_TermsOfService',
    PRIVACY_POLICY: 'Settings_PrivacyPolicy',
    SUBSCRIPTION_TERMS: 'Settings_SubscriptionTerms',
    REPORT_BUG: 'Settings_ReportBug',
    FEEDBACK: 'Settings_Feedback',
    MANAGE_ACCOUNT: 'Settings_ManageAccount',
    DELETE: 'Settings_Delete',
  },

  PROFILE: {
    ROOT: 'Profile_Root',
    FRIENDS_FRIENDS: 'Profile_FriendsFriends',
    REPORT_USER: 'Profile_ReportUser',
  },

  SESSIONS_CALENDAR: {
    FULLSCREEN: 'SessionsCalendar_Fullscreen',
  },

  SOCIAL: {
    ROOT: 'Social_Root',
    FRIEND_LIST: 'Social_FriendList',
    FRIEND_REQUESTS: 'Social_FriendRequests',
    ADD_FRIENDS: 'Social_AddFriends',
  },

  // The list behind the bell on Home. The push switches are
  // `SETTINGS.NOTIFICATIONS`.
  NOTIFICATION_CENTER: {
    ROOT: 'NotificationCenter_Root',
  },

  GROUP: {
    CREATE: 'Group_Create',
    ROOT: 'Group_Root',
    MONTH: 'Group_Month',
    MEMBERS: 'Group_Members',
    INVITE: 'Group_Invite',
    INVITE_FRIENDS: 'Group_InviteFriends',
    SETTINGS: 'Group_Settings',
    EDIT: 'Group_Edit',
    HAND_OVER: 'Group_HandOver',
    START_SESSION: 'Group_StartSession',
    REPORT: 'Group_Report',
  },

  STATISTICS: {
    ROOT: 'Statistics_Root',
  },
} as const;

type Screen = DeepValueOf<typeof SCREENS>;

export default SCREENS;
export type {Screen};
