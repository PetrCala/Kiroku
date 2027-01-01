import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import type {DrinkKey, SessionEntry} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryTarget} from '@src/types/onyx/SessionEntries';
import * as DS from './DrinkingSession';

/** A drink to log for somebody: what, how many, which serving. */
type EntryDrink = {
  /** The drink type */
  drinkKey: DrinkKey;

  /** How many of it. One by default. */
  amount?: number;
} & AddEntryOverrides;

/** A drink for `target`, as the server will store it. */
function buildEntry(
  {drinkKey, amount = 1, ts, volume_ml: volumeMl, abv}: EntryDrink,
  authorUid: UserID,
  target: SessionEntryTarget,
  now: number,
): SessionEntry {
  return {
    ts: ts ?? now,
    key: drinkKey,
    count: amount,
    source: DS.getEntrySource(),
    author_uid: authorUid,
    target_uid: target,
    created_at: now,
    ...(volumeMl !== undefined && {volume_ml: volumeMl}),
    ...(abv !== undefined && {abv}),
  };
}

export default buildEntry;
export type {EntryDrink};
