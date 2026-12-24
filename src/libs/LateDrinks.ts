import CONST from '@src/CONST';
import type {
  DrinkingSessionId,
  SessionEntry,
  SessionOpRejection,
  SessionOpRejectionList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionOpId} from '@src/types/onyx/SessionOpRejection';

/**
 * Drinks a shared session refused because it had ended too long before them
 * (RFC §6). They are the user's own drinks and are nowhere else any more: the
 * refusal took them out of the session on this device too. What is left is the
 * refused op in `SESSION_OP_REJECTIONS`, and from that they are offered as a
 * session of the user's own (`LateDrinksCard`).
 */

/** What is known of a drink the session didn't take. */
type LateDrink = Pick<
  SessionEntry,
  'ts' | 'key' | 'count' | 'source' | 'volume_ml' | 'abv'
>;

/** The late drinks of one shared session, to keep or to drop together. */
type LateDrinkOffer = {
  /** The shared session that refused them */
  sessionId: DrinkingSessionId;

  /** The refusals the offer stands for, which go once it is answered */
  opIds: SessionOpId[];

  /** The drinks, oldest first */
  drinks: LateDrink[];
};

type Refusal = [SessionOpId, SessionOpRejection];

const {ADD_ENTRY, ADD_ROUND, EDIT_ENTRY} = CONST.SESSION_OP.TYPE;
const {OUTSIDE_WINDOW, NO_ENTRY} = CONST.SHARED_SESSION.OP_ERROR_CODE;
const {UNCLAIMED_TARGET} = CONST.SHARED_SESSION;

/**
 * Whether a refusal left a drink of the user's own behind. A drink they logged
 * for nobody in particular isn't one, and neither is an edit: that drink is
 * still in the session, as it was. A round always has one for whoever logged it.
 */
function isLateDrinkRefusal({
  code,
  type,
  payload,
}: SessionOpRejection): boolean {
  return (
    code === OUTSIDE_WINDOW &&
    ((type === ADD_ENTRY && payload?.target_uid !== UNCLAIMED_TARGET) ||
      type === ADD_ROUND)
  );
}

/** The ids of the drinks a refused op was to add: all of a round's, or one. */
function getRefusedEntryIds({type, payload}: SessionOpRejection): string[] {
  if (type === ADD_ROUND) {
    return Object.keys((payload?.entries as Record<string, unknown>) ?? {});
  }
  return typeof payload?.entryId === 'string' ? [payload.entryId] : [];
}

function sortByArrival(
  rejections: SessionOpRejectionList | null | undefined,
): Refusal[] {
  return Object.entries(rejections ?? {})
    .filter(([, rejection]) => !!rejection)
    .sort(([, a], [, b]) => a.at - b.at);
}

/**
 * The refusals an offer of late drinks answers for: the drinks themselves, and
 * the edits made to them since, which the server refused in turn because it
 * never had the drink. The session's own notices leave these alone.
 */
function getLateDrinkRefusals(
  rejections: SessionOpRejectionList | null | undefined,
): Refusal[] {
  const refusals = sortByArrival(rejections);
  const lateEntries = new Set(
    refusals
      .filter(([, rejection]) => isLateDrinkRefusal(rejection))
      .flatMap(([, rejection]) =>
        getRefusedEntryIds(rejection).map(id => `${rejection.sessionId}/${id}`),
      ),
  );
  return refusals.filter(
    ([, rejection]) =>
      isLateDrinkRefusal(rejection) ||
      (rejection.type === EDIT_ENTRY &&
        rejection.code === NO_ENTRY &&
        getRefusedEntryIds(rejection).some(id =>
          lateEntries.has(`${rejection.sessionId}/${id}`),
        )),
  );
}

/** The drink an op describes, or `undefined` when it lacks what one needs. */
function readDrink(fields: Record<string, unknown>): LateDrink | undefined {
  const {ts, key, count, source, volume_ml: volumeMl, abv} = fields;
  if (
    typeof ts !== 'number' ||
    typeof key !== 'string' ||
    typeof count !== 'number' ||
    count <= 0
  ) {
    return undefined;
  }
  return {
    ts,
    key: key as LateDrink['key'],
    count,
    source: (source ?? CONST.SESSION.ENTRY_SOURCE.PHONE) as LateDrink['source'],
    ...(typeof volumeMl === 'number' && {volume_ml: volumeMl}),
    ...(typeof abv === 'number' && {abv}),
  };
}

/**
 * The late drinks to offer the user now, or `undefined` when there are none.
 * They come one shared session at a time, the one refused first.
 *
 * @param rejections The refusals nobody has answered yet
 * @param userID The signed-in user: of a round, only their own drink is theirs
 * @param sessionId Only the drinks this session refused
 */
function getLateDrinkOffer(
  rejections: SessionOpRejectionList | null | undefined,
  userID: UserID | undefined,
  sessionId?: DrinkingSessionId,
): LateDrinkOffer | undefined {
  const all = getLateDrinkRefusals(rejections);
  const offeredId = sessionId ?? all.at(0)?.[1].sessionId;
  const refusals = all.filter(
    ([, rejection]) => rejection.sessionId === offeredId,
  );
  if (!offeredId || !userID || refusals.length === 0) {
    return undefined;
  }

  const fieldsById = new Map<string, Record<string, unknown>>();
  refusals.forEach(([, {type, payload = {}}]) => {
    if (type === ADD_ROUND) {
      Object.entries((payload.entries as Record<string, unknown>) ?? {})
        .filter(([, target]) => target === userID)
        .forEach(([entryId]) => fieldsById.set(entryId, payload));
      return;
    }
    const entryId = payload.entryId as string;
    if (type === ADD_ENTRY || fieldsById.has(entryId)) {
      fieldsById.set(entryId, {...fieldsById.get(entryId), ...payload});
    }
  });
  const drinks = [...fieldsById.values()]
    .map(readDrink)
    .filter((drink): drink is LateDrink => !!drink)
    .sort((a, b) => a.ts - b.ts);
  return drinks.length > 0
    ? {sessionId: offeredId, opIds: refusals.map(([opId]) => opId), drinks}
    : undefined;
}

export {getLateDrinkOffer, getLateDrinkRefusals, isLateDrinkRefusal};
export type {LateDrink, LateDrinkOffer};
