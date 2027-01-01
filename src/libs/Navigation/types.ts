import type {
  CommonActions,
  NavigationContainerRefWithCurrent,
  NavigationState,
  NavigatorScreenParams,
  ParamListBase,
  PartialRoute,
  PartialState,
  Route,
} from '@react-navigation/native';
import type {ValueOf} from 'type-fest';
import type PlusPageSource from '@libs/PlusPageSource';
import type CONST from '@src/CONST';
import type NAVIGATORS from '@src/NAVIGATORS';
import type SCREENS from '@src/SCREENS';
import type {Route as Routes} from '@src/ROUTES';
import type {
  DrinkingSessionId,
  GroupID,
  JoinedSessionId,
} from '@src/types/onyx';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';

type NavigationRef = NavigationContainerRefWithCurrent<RootStackParamList>;

type GoBackAction = Extract<CommonActions.Action, {type: 'GO_BACK'}>;
type ResetAction = Extract<CommonActions.Action, {type: 'RESET'}>;
type SetParamsAction = Extract<CommonActions.Action, {type: 'SET_PARAMS'}>;

type ActionNavigate = {
  type: ValueOf<typeof CONST.NAVIGATION.ACTION_TYPE>;
  payload: {
    name?: string;
    key?: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    params?: any;
    path?: string;
    merge?: boolean;
  };
  source?: string;
  target?: string;
};

type StackNavigationAction =
  GoBackAction | ResetAction | SetParamsAction | ActionNavigate | undefined;

type NavigationStateRoute = NavigationState['routes'][number];
type NavigationPartialRoute<TRouteName extends string = string> = PartialRoute<
  Route<TRouteName>
>;
type StateOrRoute =
  NavigationState | NavigationStateRoute | NavigationPartialRoute;
type State<TParamList extends ParamListBase = ParamListBase> =
  NavigationState<TParamList> | PartialState<NavigationState<TParamList>>;

type BackToParams = {
  backTo?: Routes;
};

type DayOverviewNavigatorParamList = {
  [SCREENS.DAY_OVERVIEW.ROOT]: {
    userID: UserID;
    date: DateString;
  };
};

type DrinkingSessionNavigatorParamList = {
  [SCREENS.DRINKING_SESSION.ROOT]: undefined;
  [SCREENS.DRINKING_SESSION.LIVE]: {
    sessionId: DrinkingSessionId;
    backTo?: Routes;
  };
  [SCREENS.DRINKING_SESSION.EDIT]: {
    sessionId: DrinkingSessionId;
    backTo?: Routes;
  };
  [SCREENS.DRINKING_SESSION.SESSION_DATE_SCREEN]: {
    sessionId: DrinkingSessionId;
    backTo?: Routes;
  };
  [SCREENS.DRINKING_SESSION.SESSION_NAME_SCREEN]: {
    sessionId: DrinkingSessionId;
    backTo?: Routes;
  };
  [SCREENS.DRINKING_SESSION.SESSION_NOTE_SCREEN]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.SESSION_CAPTION_SCREEN]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.SESSION_TIMES_SCREEN]: {
    sessionId: DrinkingSessionId;
    backTo?: Routes;
  };
  [SCREENS.DRINKING_SESSION.SESSION_TIMEZONE_SCREEN]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.SUMMARY]: {
    sessionId: DrinkingSessionId;

    /** A friend's id opens their session read-only. Absent: the user's own. */
    ownerID?: UserID;
  };
  // The sessions people had together (JOINED_SESSIONS).
  [SCREENS.DRINKING_SESSION.JOINED]: {
    joinedId: JoinedSessionId;
  };
  // The user's own session, joined with other people's: the code to join with
  // and the friend picker.
  [SCREENS.DRINKING_SESSION.JOINED_INVITE]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.JOINED_INVITE_FRIENDS]: {
    sessionId: DrinkingSessionId;
  };
  // Shared sessions (SHARED_SESSIONS): the invite sheet with the QR code and
  // the code, the friend picker, the member list, and the drinks nobody has
  // claimed yet.
  [SCREENS.DRINKING_SESSION.INVITE]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.INVITE_FRIENDS]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.MEMBERS]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.DRINKING_SESSION.CLAIM]: {
    sessionId: DrinkingSessionId;
  };
};

// The Settings root is a bottom tab (see BottomTabNavigatorParamList); only the
// drill-down sub-screens remain in the Right-Hand-Panel modal stack.
type SettingsNavigatorParamList = {
  [SCREENS.SETTINGS.ACCOUNT.ROOT]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.USER_NAME]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.DISPLAY_NAME]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.EMAIL]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.PASSWORD]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.CONNECTED_ACCOUNTS]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.TIMEZONE]: undefined;
  [SCREENS.SETTINGS.ACCOUNT.TIMEZONE_SELECT]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.ROOT]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.LANGUAGE]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.THEME]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.FIRST_DAY_OF_WEEK]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.UNITS_TO_COLORS]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.DRINKS_TO_UNITS]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.USUAL_DRINKS]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.COLOR_PALETTE]: undefined;
  [SCREENS.SETTINGS.PREFERENCES.COLOR_PALETTE_CUSTOM]: undefined;
  [SCREENS.SETTINGS.NOTIFICATIONS]: undefined;
  [SCREENS.SETTINGS.PRIVACY.ROOT]: undefined;
  [SCREENS.SETTINGS.PRIVACY.BLOCKED_USERS]: undefined;
  [SCREENS.SETTINGS.PRIVACY.NEARBY_FRIENDS]: undefined;
  [SCREENS.SETTINGS.PRIVACY.LOCATION_HISTORY]: undefined;
  [SCREENS.SETTINGS.ADMIN.ROOT]: undefined;
  [SCREENS.SETTINGS.ADMIN.FEEDBACK]: undefined;
  [SCREENS.SETTINGS.ADMIN.BUGS]: undefined;
  [SCREENS.SETTINGS.APP_SHARE]: undefined;
  [SCREENS.SETTINGS.SUPPORT]: undefined;
  [SCREENS.SETTINGS.PLUS]: {source?: PlusPageSource} | undefined;
  [SCREENS.SETTINGS.PLUS_LAB]: undefined;
  [SCREENS.SETTINGS.HELP]: undefined;
  [SCREENS.SETTINGS.MANAGE_SUBSCRIPTION]: undefined;
  [SCREENS.SETTINGS.TERMS_OF_SERVICE]: undefined;
  [SCREENS.SETTINGS.PRIVACY_POLICY]: undefined;
  [SCREENS.SETTINGS.SUBSCRIPTION_TERMS]: undefined;
  [SCREENS.SETTINGS.REPORT_BUG]: undefined;
  [SCREENS.SETTINGS.FEEDBACK]: undefined;
  [SCREENS.SETTINGS.ABOUT]: undefined;
  [SCREENS.SETTINGS.WHATS_NEW]: undefined;
  [SCREENS.SETTINGS.MANAGE_ACCOUNT]: undefined;
  [SCREENS.SETTINGS.DELETE]: undefined;
};

type ProfileNavigatorParamList = {
  [SCREENS.PROFILE.ROOT]: {
    userID: string;
  };
  [SCREENS.PROFILE.FRIENDS_FRIENDS]: {
    userID: string;
  };
  [SCREENS.PROFILE.REPORT_USER]: {
    userID: string;

    /** A session photo's storage path, when the report is about that photo. */
    objectPath?: string;

    /** A drinking session's id, when the report is about that session. */
    sessionId?: string;
  };
};

type SessionsCalendarNavigatorParamList = {
  [SCREENS.SESSIONS_CALENDAR.FULLSCREEN]: {
    userID: string;
    /** Month the user was viewing when they opened the fullscreen calendar,
     *  formatted as 'YYYY-MM'. The FlashList centers this month on open. */
    monthYear?: string;
  };
};

// The Social root is a bottom tab (see BottomTabNavigatorParamList); only the
// drill-down sub-screens remain in the Right-Hand-Panel modal stack.
type SocialNavigatorParamList = {
  [SCREENS.SOCIAL.FRIEND_LIST]: undefined;
  [SCREENS.SOCIAL.FRIEND_REQUESTS]: undefined;
  // Add friends hub; `tab` picks "Your code" (default) or "Search".
  [SCREENS.SOCIAL.ADD_FRIENDS]:
    {tab?: ValueOf<typeof CONST.ADD_FRIENDS_TAB>} | undefined;
};

type NotificationCenterNavigatorParamList = {
  [SCREENS.NOTIFICATION_CENTER.ROOT]: undefined;
};

// Groups (docs/groups.md). The screen a link or an invite opens is a root
// screen instead, see SharedScreensParamList and AuthScreensParamList.
type GroupNavigatorParamList = {
  [SCREENS.GROUP.CREATE]: undefined;
  [SCREENS.GROUP.ROOT]: {groupID: GroupID};
  [SCREENS.GROUP.MONTH]: {groupID: GroupID};
  [SCREENS.GROUP.MEMBERS]: {groupID: GroupID};
  [SCREENS.GROUP.INVITE]: {groupID: GroupID};
  [SCREENS.GROUP.INVITE_FRIENDS]: {groupID: GroupID};
  [SCREENS.GROUP.SETTINGS]: {groupID: GroupID};
  [SCREENS.GROUP.EDIT]: {groupID: GroupID};
  // `leave`: the owner picks who takes over because they're leaving.
  [SCREENS.GROUP.HAND_OVER]: {groupID: GroupID; leave?: 'true'};
  [SCREENS.GROUP.START_SESSION]: {groupID: GroupID};
  [SCREENS.GROUP.REPORT]: {groupID: GroupID};
};

type RightModalNavigatorParamList = {
  [SCREENS.RIGHT_MODAL
    .DRINKING_SESSION]: NavigatorScreenParams<DrinkingSessionNavigatorParamList>;
  [SCREENS.RIGHT_MODAL
    .PROFILE]: NavigatorScreenParams<ProfileNavigatorParamList>;
  [SCREENS.RIGHT_MODAL.SOCIAL]: NavigatorScreenParams<SocialNavigatorParamList>;
  [SCREENS.RIGHT_MODAL.GROUP]: NavigatorScreenParams<GroupNavigatorParamList>;
  [SCREENS.RIGHT_MODAL
    .NOTIFICATION_CENTER]: NavigatorScreenParams<NotificationCenterNavigatorParamList>;
  [SCREENS.RIGHT_MODAL
    .SETTINGS]: NavigatorScreenParams<SettingsNavigatorParamList>;
};

type OnboardingModalNavigatorParamList = {
  [SCREENS.ONBOARDING.TERMS]: undefined;
  [SCREENS.ONBOARDING.DISPLAY_NAME]: undefined;
  [SCREENS.ONBOARDING.USUAL_DRINKS]: undefined;
};

/**
 * What `social?tab=<tab>` asks the Friends screen for (ROUTES.SOCIAL_TAB). The
 * names date from when the screen had two top tabs: `friendRequests` now opens
 * the friend requests screen over the list, `friendList` is the list itself.
 */
type SocialTab = 'friendList' | 'friendRequests';

type BottomTabNavigatorParamList = {
  [SCREENS.HOME]: undefined;
  [SCREENS.SOCIAL.ROOT]: {tab?: SocialTab} | undefined;
  [SCREENS.STATISTICS.ROOT]: undefined;
  [SCREENS.SETTINGS.ROOT]: undefined;
};

type SharedScreensParamList = {
  [NAVIGATORS.BOTTOM_TAB_NAVIGATOR]: NavigatorScreenParams<BottomTabNavigatorParamList>;
  // Personal invite link target; signed-out visitors land here too.
  [SCREENS.ADD_FRIEND]: {
    code: string;
  };
  // Shared session join link target (`s/<code>`); signed-out visitors land
  // here too.
  [SCREENS.SHARED_SESSION_JOIN]: {
    code: string;
  };
  // A group's link target (`g/<code>`); signed-out visitors land here too.
  [SCREENS.GROUP_JOIN]: {
    code: string;
  };
  // [SCREENS.TRANSITION_BETWEEN_APPS]: {
  //     email?: string;
  //     accountID?: number;
  //     error?: string;
  //     shortLivedAuthToken?: string;
  //     shortLivedToken?: string;
  //     authTokenType?: ValueOf<typeof CONST.AUTH_TOKEN_TYPES>;
  //     exitTo?: Routes | HybridAppRoute;
  //     shouldForceLogin: string;
  //     domain?: Routes;
  // };
  // [SCREENS.VALIDATE_LOGIN]: {
  //     accountID: string;
  //     validateCode: string;
  //     exitTo?: Routes | HybridAppRoute;
  // };
};

type PublicScreensParamList = SharedScreensParamList & {
  [SCREENS.INITIAL]: undefined;
  [SCREENS.AUTH]: {mode?: 'signUp' | 'logIn'} | undefined;
  [SCREENS.FORGOT_PASSWORD]: undefined;
  [SCREENS.FORCE_UPDATE]: undefined;
  // [SCREENS.SIGN_IN_WITH_APPLE_DESKTOP]: undefined;
  // [SCREENS.SIGN_IN_WITH_GOOGLE_DESKTOP]: undefined;
  // [SCREENS.CONNECTION_COMPLETE]: undefined;
};

type AuthScreensParamList = SharedScreensParamList & {
  [SCREENS.NOT_FOUND]: undefined;
  // Shared sessions: manual join-code entry, and accepting an invite.
  [SCREENS.SHARED_SESSION_JOIN_CODE]: undefined;
  [SCREENS.SHARED_SESSION_INVITE_ACCEPT]: {
    sessionId: DrinkingSessionId;
  };
  [SCREENS.NEARBY_MATCH]: {
    friendID: string;
  };
  // An invite to join sessions, live or over.
  [SCREENS.JOINED_SESSION_INVITE_ACCEPT]: {
    joinedId: JoinedSessionId;
  };
  // An invite to a group, waiting for an answer.
  [SCREENS.GROUP_INVITED]: {
    groupID: GroupID;
  };
  [SCREENS.RECAP]: undefined;
  [SCREENS.RECAP_PREVIEW]: {
    sessionId: DrinkingSessionId;
  };
  [NAVIGATORS.RIGHT_MODAL_NAVIGATOR]: NavigatorScreenParams<RightModalNavigatorParamList>;
  [NAVIGATORS.SESSIONS_CALENDAR_NAVIGATOR]: NavigatorScreenParams<SessionsCalendarNavigatorParamList>;
  [NAVIGATORS.DAY_OVERVIEW_NAVIGATOR]: NavigatorScreenParams<DayOverviewNavigatorParamList>;
  [NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR]: NavigatorScreenParams<OnboardingModalNavigatorParamList>;
};

type RootStackParamList = PublicScreensParamList & AuthScreensParamList;

type BottomTabName = keyof BottomTabNavigatorParamList;

export type {
  SocialTab,
  AuthScreensParamList,
  BottomTabName,
  BottomTabNavigatorParamList,
  BackToParams,
  DayOverviewNavigatorParamList,
  DrinkingSessionNavigatorParamList,
  GroupNavigatorParamList,
  OnboardingModalNavigatorParamList,
  NavigationStateRoute,
  NavigationPartialRoute,
  NavigationRef,
  ProfileNavigatorParamList,
  PublicScreensParamList,
  RightModalNavigatorParamList,
  RootStackParamList,
  SessionsCalendarNavigatorParamList,
  SettingsNavigatorParamList,
  NotificationCenterNavigatorParamList,
  SocialNavigatorParamList,
  StackNavigationAction,
  State,
  StateOrRoute,
};
