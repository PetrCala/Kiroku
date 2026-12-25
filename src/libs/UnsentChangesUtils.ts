/**
 * What a sign-out would lose. `Session.cleanupSession` empties the request
 * queue and the store, so anything the server hasn't received yet is gone.
 */
import type {OnyxEntry} from 'react-native-onyx';
import type {Request, UnsyncedSessionWriteList} from '@src/types/onyx';
import type {Timezone} from '@src/types/onyx/UserData';
import {WRITE_COMMANDS} from './API/types';
import getParkedSessionWrites from './getParkedSessionWrites';

/** `sessions` covers drinks: they're sent as part of their session. */
type UnsentChanges = 'sessions' | 'other';

/** Writes to a drinking session. */
const SESSION_COMMANDS: ReadonlySet<string> = new Set([
  WRITE_COMMANDS.UPDATE_SESSION,
  WRITE_COMMANDS.SESSION_OP,
  WRITE_COMMANDS.DELETE_SESSION,
  WRITE_COMMANDS.DELETE_SESSION_PHOTO,
]);

/**
 * Writes the app queues on its own. Losing one loses nothing the user did, and
 * some are queued on every offline launch. A command that isn't listed counts
 * as the user's.
 */
const BACKGROUND_COMMANDS: ReadonlySet<string> = new Set([
  WRITE_COMMANDS.OPEN_APP,
  WRITE_COMMANDS.RECONNECT_APP,
  WRITE_COMMANDS.SYNC_USER_STATUS,
  WRITE_COMMANDS.CAPTURE_SESSION_LOCATION,
  WRITE_COMMANDS.REGISTER_PUSH_DEVICE,
  WRITE_COMMANDS.UNREGISTER_PUSH_DEVICE,
  WRITE_COMMANDS.REGISTER_LIVE_ACTIVITY,
  WRITE_COMMANDS.UNREGISTER_LIVE_ACTIVITY,
  WRITE_COMMANDS.SET_ONBOARDING_LAST_VISITED_PATH,
]);

function isBackgroundWrite({command, data}: Request): boolean {
  // Sent by itself when the device moves to another timezone. The same command
  // with `automatic: false` is the user turning that off. Turning it on looks
  // like the automatic write, and is left out with it.
  if (command === WRITE_COMMANDS.UPDATE_AUTOMATIC_TIMEZONE) {
    return (data?.timezone as Timezone | undefined)?.automatic === true;
  }
  return BACKGROUND_COMMANDS.has(command);
}

type UnsentChangesSources = {
  /** The request queue, including the request being sent. */
  requests: Request[];

  /** Drinks in the live session that no save has delivered yet. */
  hasUnsentLiveEdits: boolean;

  /** Session saves the server refused, kept to be sent again next launch. */
  parkedSessionWrites: OnyxEntry<UnsyncedSessionWriteList>;

  /** A session delete still waiting out its undo window, with no way to send it. */
  isSessionDeleteStuck: boolean;
};

/** What's still waiting to reach the server, sessions first. */
function getUnsentChanges({
  requests,
  hasUnsentLiveEdits,
  parkedSessionWrites,
  isSessionDeleteStuck,
}: UnsentChangesSources): UnsentChanges | undefined {
  const userWrites = requests.filter(request => !isBackgroundWrite(request));
  if (
    hasUnsentLiveEdits ||
    isSessionDeleteStuck ||
    getParkedSessionWrites(parkedSessionWrites).length > 0 ||
    userWrites.some(({command}) => SESSION_COMMANDS.has(command))
  ) {
    return 'sessions';
  }
  return userWrites.length > 0 ? 'other' : undefined;
}

export default getUnsentChanges;
export type {UnsentChanges};
