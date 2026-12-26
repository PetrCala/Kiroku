import type {NativeModule} from 'react-native';

/**
 * The credential payload JS hands to the native `WatchBridge` module, which
 * forwards it to the watch via `WCSession.updateApplicationContext`. Every
 * value must be plist-safe (no null/undefined properties); the ongoing session
 * travels as a JSON string and is decoded on the watch
 * (ios/Kiroku Watch App/Connectivity/SessionConnectivity.swift).
 */
type WatchCredentialPayload = {
  /** Firebase ID token the watch sends as its Bearer header */
  idToken: string;

  /** Firebase uid the token belongs to */
  uid: string;

  /** Token expiry as epoch milliseconds */
  expiresAt: number;

  /** Which kiroku-api backend this build talks to */
  apiEnv: 'dev' | 'prod';

  /** JSON string of the whitelisted ongoing-session fields; omitted when none */
  ongoingSession?: string;

  /**
   * Whether new sessions are written as Sessions v2 (`SESSIONS_V2_SCHEMA`), so
   * a session the watch starts on its own takes the same shape
   */
  sessionsV2Schema: boolean;

  /**
   * Whether the watch may have its own sign-in (`WATCH_STANDALONE`). `false`
   * makes a linked watch unlink itself. Omitted while the app doesn't know yet,
   * which changes nothing on the watch.
   */
  standalone?: boolean;

  /**
   * The single-use code the watch trades for its own sign-in. Omitted when it
   * needs none, or when there is none yet: the native module then repeats the
   * one it sent, until the watch reports that it is linked or the login ends.
   */
  linkCode?: string;
};

/** What the native module knows about the watch */
type WatchState = {
  /** A watch is paired with this phone and has the Kiroku app */
  isWatchAppInstalled: boolean;

  /**
   * The account the watch has its own sign-in for, if any. Only when the watch
   * got it with the last link code sent in this login: whatever else it reports
   * is about a sign-in that has ended or been replaced.
   */
  linkedUid?: string;

  /**
   * The account a link code has gone out for since a person last signed out, if
   * any. Remembered across launches, and when a login ends by itself.
   */
  linkCodeSentFor?: string;
};

/**
 * The native module surface (ios/kiroku/WatchBridge.swift). It sends
 * `watchStateChanged` when what `getWatchState` answers may have changed.
 */
type WatchBridgeModule = NativeModule & {
  updateCredential: (payload: WatchCredentialPayload) => void;
  /** Nobody is signed in. The native module knows whether a person signed out. */
  clearCredential: () => void;
  /**
   * A person is about to sign out of this account, or `null` when the login has
   * ended already. Resolves once that is stored.
   */
  markSignOut: (uid: string | null) => Promise<void>;
  /** The sign-out failed after `markSignOut`. */
  cancelSignOut: () => void;
  getWatchState: () => Promise<WatchState>;
};

export type {WatchBridgeModule, WatchCredentialPayload, WatchState};
