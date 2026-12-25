import Onyx from 'react-native-onyx';
import type {Connection, OnyxCollection, OnyxEntry} from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import omitHeldSession from '@libs/omitHeldSession';
import {isPendingRemoval} from '@libs/SharedSessionRights';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  HeldSessionDelete,
  Modal,
  PlusLab,
  SharedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import {getActiveLab, isPlanOnWith} from './lab';

/**
 * Where Home is in this run of the app, and what our own ads on it know of the
 * sessions and of what's open (docs/premium.md, 4.2).
 *
 * Logging is never slowed. So the ads don't listen to the live session, or to
 * anything else that changes as one starts: they'd all render at the tap, take
 * themselves off a Home that nobody sees any more, and make the session's screen
 * wait for that. They go by the look here. It stands still from the moment a
 * session is being opened until Home is in front again, and is up to date in the
 * same render that Home comes back in.
 *
 * With the plan off nothing here listens to anything of a session either, only
 * to whether Home is busy.
 */
type HomeLook = {
  /** Which time it is that Home is in front. 0 before the first */
  visitNo: number;

  /** Whether a session is on, their own or a shared one */
  isSessionLive: boolean;

  /** Their sessions, as every screen shows them. `undefined` until they're read */
  sessions: DrinkingSessionList | undefined;

  /**
   * Something is open over Home: a notice, a menu, a sheet, another screen. The
   * offer to undo a deleted session counts too, as the page would cover it
   */
  isModalOpen: boolean;

  /** The same without the other screens: one may still be sliding away */
  isMenuOpen: boolean;

  /** Whether all of that has been read. Until then nothing seems to be there */
  isRead: boolean;
};

/** What the look is made of, as it's stored now. */
type Stored = {
  liveSession: OnyxEntry<DrinkingSession>;
  sharedSessions: OnyxCollection<SharedSession>;
  sessionsByUser: OnyxEntry<UserDrinkingSessionsList>;
  heldDelete: OnyxEntry<HeldSessionDelete>;
  modal: OnyxEntry<Modal>;
};

const STORED_COUNT = 5;

// Stable, for somebody whose sessions are loaded and who has none.
const EMPTY_SESSIONS: DrinkingSessionList = {};

let stored: Partial<Stored> = {};

/** Home is waiting for something, and says so over everything that's on it. */
let isHomeBusy = false;

/** The sessions without one that was just deleted. Made again when asked for */
let shownSessions: OnyxEntry<UserDrinkingSessionsList>;
let areShownSessionsOld = false;

let look: HomeLook = {
  visitNo: 0,
  isSessionLive: false,
  sessions: undefined,
  isModalOpen: false,
  isMenuOpen: false,
  isRead: false,
};
const lookListeners = new Set<() => void>();

/** `undefined` until Home has been drawn for the first time. */
let place: 'front' | 'behind' | undefined;
const placeListeners = new Set<() => void>();
let homeVisits = 0;
let homeEnteredAt = 0;

/** Whether they've touched anything on Home since. Then no page opens over it. */
let isHomeTouched = false;
const homeTouchListeners = new Set<() => void>();

const addTo = (listeners: Set<() => void>) => (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Whether nobody is looking at Home: another screen is in front of it, or it's
 * waiting for one to open. That one has to be told apart from a session that
 * began on another phone. The button on Home puts up its loading text before it
 * makes the session, and the session's screen takes it down.
 *
 * No ad comes up meanwhile.
 */
function isHeld(): boolean {
  return place === 'behind' || isHomeBusy;
}

function isSessionLive(): boolean {
  const {liveSession, sharedSessions} = stored;
  if (!liveSession?.ongoing) {
    return false;
  }
  // One they're on their way out of is over for them.
  const shared =
    sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${liveSession.id}`];
  return !isPendingRemoval(shared, FeatureFlags.getAccountID());
}

function getSessions(): DrinkingSessionList | undefined {
  if (areShownSessionsOld) {
    shownSessions = omitHeldSession(
      stored.sessionsByUser ?? undefined,
      stored.heldDelete ?? undefined,
    );
    areShownSessionsOld = false;
  }
  const accountID = FeatureFlags.getAccountID();
  const own = accountID ? shownSessions?.[accountID] : undefined;
  return own === null ? EMPTY_SESSIONS : own;
}

/** Take a new look, if anybody is looking at Home, and tell who goes by it. */
function takeLook(): void {
  if (isHeld()) {
    return;
  }
  const {modal, heldDelete} = stored;
  const next: HomeLook = {
    visitNo: homeVisits,
    isSessionLive: isSessionLive(),
    sessions: getSessions(),
    // The update notice and every menu are modals, and so is an open screen on
    // the right. One that closes still counts as visible at the moment Home
    // comes to the front.
    isModalOpen:
      !!modal?.isVisible ||
      !!modal?.willAlertModalBecomeVisible ||
      !!heldDelete,
    isMenuOpen: !!modal?.willAlertModalBecomeVisible,
    isRead: Object.keys(stored).length === STORED_COUNT,
  };
  const names = Object.keys(next) as Array<keyof HomeLook>;
  if (names.every(name => next[name] === look[name])) {
    return;
  }
  look = next;
  lookListeners.forEach(listener => listener());
}

const getLook = (): HomeLook => look;

/** Hear of a new look. While nobody looks at Home there's none. */
const subscribeToLook = addTo(lookListeners);

/** Home is in front. Saying it again changes nothing. */
function enterHome(): void {
  if (place === 'front') {
    return;
  }
  place = 'front';
  isHomeTouched = false;
  homeVisits += 1;
  homeEnteredAt = Date.now();
  takeLook();
  placeListeners.forEach(listener => listener());
}

/** Another screen is in front of Home, or beside it. */
function leaveHome(): void {
  if (place === 'behind') {
    return;
  }
  place = 'behind';
  placeListeners.forEach(listener => listener());
}

/**
 * Home shows behind a screen they've begun to swipe away. With a session live
 * the ads go now, and not once that screen has let go of Home. It's no visit
 * yet: they can still change their mind.
 */
function peekAtHome(): void {
  if (place !== 'behind' || look.isSessionLive || !isSessionLive()) {
    return;
  }
  look = {...look, isSessionLive: true};
  lookListeners.forEach(listener => listener());
}

const isHomeInFront = (): boolean => place === 'front';

/** Hear of Home coming to the front and going behind another screen. */
const subscribeToPlace = addTo(placeListeners);

/**
 * The app came back after a while, with Home in front all along: its touches
 * start over. It isn't a return to Home, so no page opens over it.
 */
function reopenHome(): void {
  isHomeTouched = false;
}

/** A finger went down on Home, wherever on it that was. */
function touchHome(): void {
  if (place !== 'front' || isHomeTouched) {
    return;
  }
  isHomeTouched = true;
  homeTouchListeners.forEach(listener => listener());
}

/** Hear of the first touch after each return to Home. */
const subscribeToHomeTouch = addTo(homeTouchListeners);

/**
 * Whether they came back to Home from another screen in the last `withinMs`, and
 * haven't touched anything there yet. Never as the app opens. Coming back to the
 * app isn't that either, as Home was in front all along.
 */
function isBackOnHome(withinMs: number): boolean {
  return (
    place === 'front' &&
    !isHomeTouched &&
    homeVisits > 1 &&
    Date.now() - homeEnteredAt < withinMs
  );
}

/** Keeps what's stored under a name, and takes a look at Home with it. */
const keep =
  <TName extends keyof Stored>(name: TName) =>
  (value: Stored[TName]) => {
    stored = {...stored, [name]: value};
    takeLook();
  };

const keepSessions = <TName extends 'sessionsByUser' | 'heldDelete'>(
  name: TName,
) => {
  const keepValue = keep(name);
  return (value: Stored[TName]) => {
    areShownSessionsOld = true;
    keepValue(value);
  };
};

const keepModal = keep('modal');

function listen(): Connection[] {
  return [
    Onyx.connectWithoutView({
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      callback: keep('liveSession'),
    }),
    Onyx.connectWithoutView({
      key: ONYXKEYS.COLLECTION.SHARED_SESSION,
      waitForCollectionCallback: true,
      callback: keep('sharedSessions'),
    }),
    Onyx.connectWithoutView({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: keepSessions('sessionsByUser'),
    }),
    Onyx.connectWithoutView({
      key: ONYXKEYS.HELD_SESSION_DELETE,
      callback: keepSessions('heldDelete'),
    }),
    Onyx.connectWithoutView({
      key: ONYXKEYS.MODAL,
      callback: modal => {
        keepModal(modal);
        // A menu can open without a touch: from the keyboard, or by a screen
        // reader.
        if (modal?.willAlertModalBecomeVisible) {
          touchHome();
        }
      },
    }),
  ];
}

let connections: Connection[] | undefined;
let lab: PlusLab | undefined;

/** The plan came or went, or somebody else signed in. */
function followPlan(): void {
  if (isPlanOnWith(lab, FeatureFlags.isEnabled('KIROKU_PLUS'))) {
    connections = connections ?? listen();
  } else if (connections) {
    connections.forEach(connection => Onyx.disconnect(connection));
    connections = undefined;
    stored = {};
    areShownSessionsOld = true;
  }
  takeLook();
}

/**
 * Start to follow Home, and the rest as soon as the plan is on. Called as the app
 * starts and not by the first component that asks: the card on Home is there in
 * the first frame or not at all.
 */
function start(): void {
  Onyx.connectWithoutView({
    key: ONYXKEYS.APP_LOADING_TEXT,
    callback: value => {
      isHomeBusy = !!value;
      if (isHomeBusy) {
        // A session can be started without a touch as well.
        touchHome();
      }
      takeLook();
    },
  });
  FeatureFlags.subscribe(followPlan);
  Onyx.connectWithoutView({
    key: ONYXKEYS.PLUS_LAB,
    callback: value => {
      lab = getActiveLab(value);
      followPlan();
    },
  });
}

export {
  enterHome,
  getLook,
  isBackOnHome,
  isHeld,
  isHomeInFront,
  leaveHome,
  peekAtHome,
  reopenHome,
  start,
  subscribeToHomeTouch,
  subscribeToLook,
  subscribeToPlace,
  touchHome,
};
export type {HomeLook};
