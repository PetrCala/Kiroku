import Onyx from 'react-native-onyx';
import type {KeyValueMapping, OnyxEntry, OnyxKey} from 'react-native-onyx';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import Log from '@libs/Log';
import {
  getRecapCandidate,
  getRecapNow,
  isMorningRecapEnabled,
} from '@libs/MorningRecap';
import omitHeldSession from '@libs/omitHeldSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

/** A key's value as the device holds it. It answers when nothing is stored too. */
function readStored<TKey extends OnyxKey>(
  key: TKey,
): Promise<OnyxEntry<KeyValueMapping[TKey]>> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve((value ?? undefined) as OnyxEntry<KeyValueMapping[TKey]>);
      },
    });
  });
}

async function isRecapNight(live: DrinkingSession): Promise<boolean> {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    return false;
  }
  const [sessionsByUser, held, draft, done] = await Promise.all([
    readStored(ONYXKEYS.CACHED_DRINKING_SESSIONS),
    readStored(ONYXKEYS.HELD_SESSION_DELETE),
    readStored(ONYXKEYS.MORNING_RECAP_DRAFT),
    readStored(ONYXKEYS.MORNING_RECAP_DONE),
  ]);
  const stored = omitHeldSession(sessionsByUser, held)?.[userID] ?? undefined;
  return !!getRecapCandidate({stored, live}, getRecapNow(), done, draft);
}

/**
 * Whether the running session looks like the night the morning recap is for, so
 * the app stays on Home and lets the recap open there (`MorningRecapGuard`).
 *
 * The boot splash waits for the answer, so it goes by what the device holds and
 * never by the server. It's read once and not followed: with the recap off
 * nothing is read at all, and nothing renders for it either way. Whatever goes
 * wrong, the app starts as it does without the recap.
 */
function isRecapNightOnColdStart(
  live: OnyxEntry<DrinkingSession>,
): Promise<boolean> {
  if (!live || !isMorningRecapEnabled()) {
    return Promise.resolve(false);
  }
  return isRecapNight(live).catch((error: unknown) => {
    Log.warn('[MorningRecap] Could not tell whether last night is still on', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  });
}

export default isRecapNightOnColdStart;
