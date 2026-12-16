import type {DrinkProfile} from '@libs/DrinkRanking/types';
import type {
  DrinkingSession,
  DrinkingSessionId,
  Preferences,
} from '@src/types/onyx';

type DrinkingSessionOverviewProps = {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;

  /** Render as a non-interactive tile: no navigation into the session summary,
   *  no menu, no swipe, no ongoing button. Used for viewing a friend's
   *  sessions. */
  readOnly?: boolean;

  /** Open the session for editing on a long-press, a shortcut past the row's
   *  menu. No-op for read-only (friend) tiles and ongoing sessions, which can't
   *  be edited. */
  enableLongPressToEdit?: boolean;

  /** Open the menu of a finished session. Passing it is what gives the row its
   *  "more" button and the swipe that uncovers Edit and Delete. The list holds
   *  the menu, one for all of its rows (see `useSessionMenu`). */
  onOpenMenu?: (target: SessionMenuTarget) => void;

  /** Preferences to use for color/unit computation. Falls back to the current
   *  user's preferences when omitted — pass the viewed user's preferences when
   *  rendering someone else's session. */
  preferences?: Preferences;

  /** The signed-in user's drink profile, which orders the drink-type strip.
   *  Required rather than read here, because building it walks the whole
   *  session list and these tiles are rendered in lists: the list reads it once
   *  with `useDrinkProfile` and passes it to every tile. It is always the
   *  viewer's own profile, including on someone else's session, since the
   *  order is how the viewer reads a session, not a property of it. */
  drinkProfile: DrinkProfile;
};

/** The session a list's menu is about. */
type SessionMenuTarget = {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;
};

export default DrinkingSessionOverviewProps;
export type {SessionMenuTarget};
