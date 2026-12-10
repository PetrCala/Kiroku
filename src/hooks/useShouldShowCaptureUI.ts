import {isSchemaV2Session} from '@libs/SessionEntries';
import type {DrinkingSession} from '@src/types/onyx';
import useFeatureFlag from './useFeatureFlag';

/**
 * Whether a session gets the Sessions v2 capture UI: servings, retro-add, the
 * timeline with per-drink edit, undo and session times.
 *
 * It takes both. A schema 2 session has the entries that UI writes into, and
 * `SESSIONS_V2_SCHEMA` holds it back from a release. The schema alone is not
 * enough: the backfill (RFC §11) turned old sessions into schema 2, whatever
 * the flag says. How drinks are saved still follows the schema.
 */
function useShouldShowCaptureUI(session: DrinkingSession | undefined): boolean {
  const isFlagOn = useFeatureFlag('SESSIONS_V2_SCHEMA');
  return isFlagOn && isSchemaV2Session(session);
}

export default useShouldShowCaptureUI;
