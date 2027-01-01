import type {ValueOf} from 'type-fest';
import type {SocialTab} from '@libs/Navigation/types';
import type PlusPageSource from '@libs/PlusPageSource';
import type CONST from './CONST';
import type {DrinkingSessionId, GroupID, JoinedSessionId} from './types/onyx';
import type {UserID, DateString} from './types/onyx/OnyxCommon';

/**
 * Builds a URL with an encoded URI component for the `backTo` param which can be added to the end of URLs
 */
function getUrlWithBackToParam<TUrl extends string>(
  url: TUrl,
  backTo?: string,
): `${TUrl}` | `${TUrl}?backTo=${string}` | `${TUrl}&backTo=${string}` {
  const backToParam = backTo
    ? (`${url.includes('?') ? '&' : '?'}backTo=${encodeURIComponent(backTo)}` as const)
    : '';
  return `${url}${backToParam}` as const;
}

const PUBLIC_SCREENS_ROUTES = {
  ROOT: '',
  FORCE_UPDATE: 'force-update',
  INITIAL: 'initial',
  AUTH: 'auth',
  FORGOT_PASSWORD: 'forgot-password',
  TRANSITION_BETWEEN_APPS: 'transition',
} as const;

const ROUTES = {
  ...PUBLIC_SCREENS_ROUTES,

  HOME: 'home',

  DAY_OVERVIEW: {
    route: 'day-overview/:userID/:date',
    getRoute: (userID: UserID, date: DateString) =>
      `day-overview/${userID}/${date}` as const,
  },

  DRINKING_SESSION: {
    route: 'drinking-session/:sessionId',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}` as const,
  },
  DRINKING_SESSION_LIVE: {
    route: 'drinking-session/:sessionId/live',
    getRoute: (sessionId: DrinkingSessionId, backTo = '') =>
      getUrlWithBackToParam(
        `drinking-session/${sessionId}/live` as const,
        backTo,
      ),
  },
  DRINKING_SESSION_EDIT: {
    route: 'drinking-session/:sessionId/edit',
    getRoute: (sessionId: DrinkingSessionId, backTo = '') =>
      getUrlWithBackToParam(
        `drinking-session/${sessionId}/edit` as const,
        backTo,
      ),
  },
  DRINKING_SESSION_SESSION_DATE_SCREEN: {
    route: 'drinking-session/:sessionId/session-date-screen',
    getRoute: (sessionId: DrinkingSessionId, backTo = '') =>
      getUrlWithBackToParam(
        `drinking-session/${sessionId}/session-date-screen` as const,
        backTo,
      ),
  },
  DRINKING_SESSION_SESSION_NAME_SCREEN: {
    route: 'drinking-session/:sessionId/session-name-screen',
    getRoute: (sessionId: DrinkingSessionId, backTo = '') =>
      getUrlWithBackToParam(
        `drinking-session/${sessionId}/session-name-screen` as const,
        backTo,
      ),
  },
  DRINKING_SESSION_SESSION_NOTE_SCREEN: {
    route: 'drinking-session/:sessionId/session-note-screen',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/session-note-screen` as const,
  },
  DRINKING_SESSION_SESSION_CAPTION_SCREEN: {
    route: 'drinking-session/:sessionId/session-caption-screen',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/session-caption-screen` as const,
  },
  DRINKING_SESSION_SESSION_TIMES_SCREEN: {
    route: 'drinking-session/:sessionId/session-times-screen',
    getRoute: (sessionId: DrinkingSessionId, backTo = '') =>
      getUrlWithBackToParam(
        `drinking-session/${sessionId}/session-times-screen` as const,
        backTo,
      ),
  },
  DRINKING_SESSION_SESSION_TIMEZONE_SCREEN: {
    route: 'drinking-session/:sessionId/session-timezone-screen',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/session-timezone-screen` as const,
  },
  DRINKING_SESSION_SUMMARY: {
    route: 'drinking-session/:sessionId/summary',
    // `ownerID` opens a friend's session read-only (docs/session-feed.md, 3).
    // Without it the session is the signed-in user's own, as every older link
    // assumes.
    getRoute: (sessionId: DrinkingSessionId, ownerID?: UserID) =>
      ownerID
        ? (`drinking-session/${sessionId}/summary?ownerID=${ownerID}` as const)
        : (`drinking-session/${sessionId}/summary` as const),
  },

  // The sessions people had together (docs/joined-sessions.md, 7), only behind
  // JOINED_SESSIONS. It opens in the stack of a session's own pages, because
  // each of them leads to one.
  JOINED_SESSION: {
    route: 'joined/:joinedId',
    getRoute: (joinedID: JoinedSessionId) => `joined/${joinedID}` as const,
  },

  // Asking people to join sessions, live or once the evening is over, and who is
  // there. Of the user's own session, only behind JOINED_SESSIONS.
  DRINKING_SESSION_JOINED_INVITE: {
    route: 'drinking-session/:sessionId/joined-invite',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/joined-invite` as const,
  },
  DRINKING_SESSION_JOINED_INVITE_FRIENDS: {
    route: 'drinking-session/:sessionId/joined-invite-friends',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/joined-invite-friends` as const,
  },

  // Shared sessions (Sessions v2 W6a). Opening the invite sheet promotes a solo
  // session to a shared one, so these only exist behind SHARED_SESSIONS.
  DRINKING_SESSION_INVITE: {
    route: 'drinking-session/:sessionId/invite',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/invite` as const,
  },
  DRINKING_SESSION_INVITE_FRIENDS: {
    route: 'drinking-session/:sessionId/invite-friends',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/invite-friends` as const,
  },
  DRINKING_SESSION_MEMBERS: {
    route: 'drinking-session/:sessionId/members',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/members` as const,
  },
  DRINKING_SESSION_CLAIM: {
    route: 'drinking-session/:sessionId/claim',
    getRoute: (sessionId: DrinkingSessionId) =>
      `drinking-session/${sessionId}/claim` as const,
  },

  // The morning recap (docs/morning-recap.md), behind MORNING_RECAP. The second
  // one tries it out on any session and saves nothing: test builds only.
  RECAP: 'recap',
  RECAP_PREVIEW: {
    route: 'recap/preview/:sessionId',
    getRoute: (sessionId: DrinkingSessionId) =>
      `recap/preview/${sessionId}` as const,
  },

  ONBOARDING_TERMS: 'onboarding/terms',
  ONBOARDING_DISPLAY_NAME: 'onboarding/display-name',
  ONBOARDING_USUAL_DRINKS: 'onboarding/usual-drinks',

  SETTINGS: 'settings',

  SETTINGS_ABOUT: 'settings/about',
  // The notes of every version. Announcements in the bell's list point here
  // (docs/whats-new.md, 6), so the path can't change.
  SETTINGS_WHATS_NEW: 'settings/about/whats-new',
  SETTINGS_ACCOUNT: 'settings/account',
  SETTINGS_USER_NAME: 'settings/user-name',
  SETTINGS_DISPLAY_NAME: 'settings/display-name',
  SETTINGS_EMAIL: 'settings/email',
  SETTINGS_PASSWORD: 'settings/password',
  SETTINGS_CONNECTED_ACCOUNTS: 'settings/connected-accounts',
  SETTINGS_TIMEZONE: 'settings/timezone',
  SETTINGS_TIMEZONE_SELECT: 'settings/timezone-select',
  // SETTINGS_TIMEZONE_SELECT: {
  //   route: 'settings/timezone-select',
  //   getRoute: (selected: SelectedTimezone, backTo?: string) =>
  //     getUrlWithBackToParam(
  //       `settings/timezone-select?timezone=${selected}`,
  //       backTo,
  //     ),
  // },

  SETTINGS_APP_SHARE: 'settings/app-share',
  SETTINGS_PREFERENCES: 'settings/preferences',
  SETTINGS_PRIVACY: 'settings/privacy',
  SETTINGS_NOTIFICATIONS: 'settings/notifications',
  SETTINGS_PRIVACY_BLOCKED_USERS: 'settings/privacy/blocked-users',
  SETTINGS_PRIVACY_NEARBY_FRIENDS: 'settings/privacy/nearby-friends',
  SETTINGS_PRIVACY_LOCATION_HISTORY: 'settings/privacy/location-history',
  SETTINGS_LANGUAGE: 'settings/preferences/language',
  SETTINGS_THEME: 'settings/preferences/theme',
  SETTINGS_FIRST_DAY_OF_WEEK: 'settings/preferences/first-day-of-week',
  SETTINGS_UNITS_TO_COLORS: 'settings/preferences/units-to-colors',
  SETTINGS_DRINKS_TO_UNITS: 'settings/preferences/drinks-to-units',
  SETTINGS_USUAL_DRINKS: 'settings/preferences/usual-drinks',
  SETTINGS_COLOR_PALETTE: 'settings/preferences/color-palette',
  SETTINGS_COLOR_PALETTE_CUSTOM: 'settings/preferences/color-palette/custom',

  SETTINGS_SUPPORT: 'settings/support',
  // Kiroku Plus. `source` is what opened it.
  SETTINGS_PLUS: {
    route: 'settings/plus',
    getRoute: (source?: PlusPageSource) =>
      source
        ? (`settings/plus?source=${source}` as const)
        : ('settings/plus' as const),
  },
  // Only in builds that have the lab (`isLabAvailable`).
  SETTINGS_PLUS_LAB: 'settings/plus-lab',
  SETTINGS_HELP: 'settings/help',
  SETTINGS_MANAGE_SUBSCRIPTION: 'settings/manage-subscription',
  SETTINGS_TERMS_OF_SERVICE: 'settings/terms-of-service',
  SETTINGS_PRIVACY_POLICY: 'settings/privacy-policy',
  SETTINGS_SUBSCRIPTION_TERMS: 'settings/subscription-terms',
  SETTINGS_REPORT_BUG: 'settings/report-bug',
  SETTINGS_FEEDBACK: 'settings/feedback',
  SETTINGS_MANAGE_ACCOUNT: 'settings/manage-account',
  SETTINGS_DELETE: 'settings/delete',
  SETTINGS_ADMIN: 'settings/admin',
  SETTINGS_ADMIN_FEEDBACK: 'settings/admin/feedback',
  SETTINGS_ADMIN_BUGS: 'settings/admin/bugs',

  PROFILE: {
    route: 'profile/:userID',
    getRoute: (userID: UserID) => `profile/${userID}` as const,
  },
  PROFILE_FRIENDS_FRIENDS: {
    route: 'profile/:userID/friends',
    getRoute: (userID: UserID) => `profile/${userID}/friends` as const,
  },
  PROFILE_REPORT_USER: {
    route: 'profile/:userID/report',
    // `objectPath` names one of the user's session photos when the report is
    // about that photo rather than the user in general (RFC §9). `sessionId`
    // names one of their drinking sessions the same way.
    getRoute: (userID: UserID, objectPath?: string, sessionId?: string) => {
      if (objectPath) {
        return `profile/${userID}/report?objectPath=${encodeURIComponent(objectPath)}` as const;
      }
      if (sessionId) {
        return `profile/${userID}/report?sessionId=${encodeURIComponent(sessionId)}` as const;
      }
      return `profile/${userID}/report` as const;
    },
  },

  SESSIONS_CALENDAR_FULLSCREEN: {
    route: 'sessions-calendar/:userID',
    getRoute: (userID: UserID, monthYear?: string) => {
      const qs = monthYear ? `?monthYear=${monthYear}` : '';
      return `sessions-calendar/${userID}${qs}` as const;
    },
  },

  // The list behind the bell on Home. The push switches are
  // `SETTINGS_NOTIFICATIONS`.
  NOTIFICATION_CENTER: 'notifications',

  SOCIAL: 'social',
  // The Friends tab, asked for its list or for the friend requests screen over
  // it (SocialScreen reads the `tab` param). Link-building only; the linking
  // config maps `social`.
  SOCIAL_TAB: {
    route: 'social',
    getRoute: (tab: SocialTab) => `social?tab=${tab}` as const,
  },

  // Causes an error
  // SOCIAL: {
  //   route: 'social/:screen',
  //   getRoute: (screen: DeepValueOf<typeof SCREENS.SOCIAL>) =>
  //     `social/${screen}` as const,
  // },
  SOCIAL_FRIEND_LIST: 'social/friend-list',
  SOCIAL_FRIEND_REQUESTS: 'social/friend-requests',
  // Add friends hub: the "Your code" tab (default) and the "Search" tab.
  SOCIAL_ADD_FRIENDS: {
    route: 'social/add-friends',
    getRoute: (tab?: ValueOf<typeof CONST.ADD_FRIENDS_TAB>) =>
      tab
        ? (`social/add-friends?tab=${tab}` as const)
        : ('social/add-friends' as const),
  },

  // Personal friend invite link target (https://app.kiroku.cz/add/<code>).
  // Registered in both the public and the signed-in root stacks.
  ADD_FRIEND: {
    route: 'add/:code',
    getRoute: (code: string) => `add/${code}` as const,
  },

  // Shared session join link target (https://app.kiroku.cz/s/<code>, also what
  // the QR code encodes). Registered in both the public and the signed-in root
  // stacks, like ADD_FRIEND, so a signed-out visitor sees the preview first.
  SHARED_SESSION_JOIN: {
    route: 's/:code',
    getRoute: (code: string) => `s/${code}` as const,
  },
  // Type a join code by hand. Reached from the Friends tab.
  SHARED_SESSION_JOIN_CODE: 'join',
  // Accept or decline a pending invite to a shared session.
  SHARED_SESSION_INVITE_ACCEPT: {
    route: 'session-invite/:sessionId',
    getRoute: (sessionId: DrinkingSessionId) =>
      `session-invite/${sessionId}` as const,
  },
  // A friend who might be nearby (docs/nearby-join.md): invite them, or ask to
  // join them.
  NEARBY_MATCH: {
    route: 'nearby/:friendID',
    getRoute: (friendID: string) => `nearby/${friendID}` as const,
  },
  // The same for an invite to join sessions, during the evening or after it. The
  // path a push about one opens, so kiroku-api names it too.
  JOINED_SESSION_INVITE_ACCEPT: {
    route: 'joined-invite/:joinedId',
    getRoute: (joinedID: JoinedSessionId) =>
      `joined-invite/${joinedID}` as const,
  },

  // Groups, shown to people as "Crews" (docs/groups.md), behind GROUPS. The
  // link (https://app.kiroku.cz/g/<code>, also what the QR code holds) is in
  // both root stacks, like SHARED_SESSION_JOIN.
  GROUP_JOIN: {
    route: 'g/:code',
    getRoute: (code: string) => `g/${code}` as const,
  },
  // Answer an invite: the same screen as the link's. The path a push about an
  // invite opens, so kiroku-api names it too.
  GROUP_INVITED: {
    route: 'groups/:groupID/invited',
    getRoute: (groupID: GroupID) => `groups/${groupID}/invited` as const,
  },
  // Never a group's id: those have 20 characters.
  GROUP_CREATE: 'groups/new',
  // The path a push about a group opens, so kiroku-api names it too.
  GROUP: {
    route: 'groups/:groupID',
    getRoute: (groupID: GroupID) => `groups/${groupID}` as const,
  },
  GROUP_MONTH: {
    route: 'groups/:groupID/month',
    getRoute: (groupID: GroupID) => `groups/${groupID}/month` as const,
  },
  GROUP_MEMBERS: {
    route: 'groups/:groupID/members',
    getRoute: (groupID: GroupID) => `groups/${groupID}/members` as const,
  },
  // The QR code and the link.
  GROUP_INVITE: {
    route: 'groups/:groupID/invite',
    getRoute: (groupID: GroupID) => `groups/${groupID}/invite` as const,
  },
  GROUP_INVITE_FRIENDS: {
    route: 'groups/:groupID/invite-friends',
    getRoute: (groupID: GroupID) => `groups/${groupID}/invite-friends` as const,
  },
  GROUP_SETTINGS: {
    route: 'groups/:groupID/settings',
    getRoute: (groupID: GroupID) => `groups/${groupID}/settings` as const,
  },
  GROUP_EDIT: {
    route: 'groups/:groupID/edit',
    getRoute: (groupID: GroupID) => `groups/${groupID}/edit` as const,
  },
  // Pick who gets the group. With `leave` the owner leaves it right after.
  GROUP_HAND_OVER: {
    route: 'groups/:groupID/hand-over',
    getRoute: (groupID: GroupID, isLeaving = false) =>
      isLeaving
        ? (`groups/${groupID}/hand-over?leave=true` as const)
        : (`groups/${groupID}/hand-over` as const),
  },
  GROUP_START_SESSION: {
    route: 'groups/:groupID/start-session',
    getRoute: (groupID: GroupID) => `groups/${groupID}/start-session` as const,
  },
  GROUP_REPORT: {
    route: 'groups/:groupID/report',
    getRoute: (groupID: GroupID) => `groups/${groupID}/report` as const,
  },

  STATISTICS: 'statistics',
} as const;

export {getUrlWithBackToParam, PUBLIC_SCREENS_ROUTES};
export default ROUTES;

type ExtractRouteName<TRoute> = TRoute extends {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getRoute: (...args: any[]) => infer TRouteName;
}
  ? TRouteName
  : TRoute;

/**
 * Represents all routes in the app as a union of literal strings.
 */
type Route = {
  [K in keyof typeof ROUTES]: ExtractRouteName<(typeof ROUTES)[K]>;
}[keyof typeof ROUTES];

export type {Route};
