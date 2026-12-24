import CONST from '@src/CONST';
import type {
  DrinkingSessionId,
  SessionOpRejection,
  SessionOpRejectionList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {LateDrink, SessionOpId} from '@src/types/onyx/SessionOpRejection';
import type {SessionOpParams} from './API/parameters';

/**
 * Drinks a shared session refused because it had ended too long before them
 * (RFC §6). They are the user's own drinks and are nowhere else any more: the
 * refusal took them out of the session on this device too. What is left is in
 * the refusal's record in `SESSION_OP_REJECTIONS`, and from that they are
 * offered as a session of the user's own (`LateDrinksCard`).
 */

/** The late drinks of one shared session, to keep or to drop together. */
type LateDrinkOffer = {
  /** The shared session that refused them */
  sessionId: DrinkingSessionId;

  /** The refusals the offer stands for, which go once it is answered */
  opIds: SessionOpId[];

  /** The drinks, oldest first */
  drinks: LateDrink[];
};

type Op = Pick<SessionOpParams, 'type' | 'payload'>;

const {ADD_ENTRY, ADD_ROUND} = CONST.SESSION_OP.TYPE;

/** Whose each drink is that an op adds, by entry id. Empty for any other op. */
function getAddedTargets(
  {type, payload}: Partial<Op>,
  userID?: UserID,
): Record<string, unknown> {
  if (type === ADD_ROUND) {
    return (payload?.entries as Record<string, unknown> | undefined) ?? {};
  }
  return type === ADD_ENTRY && typeof payload?.entryId === 'string'
    ? {[payload.entryId]: payload.target_uid ?? userID}
    : {};
}

/** The drink an entry or an op describes, or `undefined` when it lacks one. */
function readDrink(
  fields: Record<string, unknown> | undefined,
): LateDrink | undefined {
  const {ts, key, count, source, volume_ml: volumeMl, abv} = fields ?? {};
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
 * The user's own drinks in an add the session refused, by entry id. They are
 * read off this device, not off the op: the user may have changed a drink since
 * they logged it, removed it, given it to the table or claimed it, and the
 * server, which never had it, is going to refuse all of that as well.
 *
 * @param op The refused op
 * @param userID The signed-in user, who logged the drinks
 * @param heldEntries The session's entries as this device has them: the shared
 *   session's, which say whose a drink is, then the live session's, which have
 *   the user's own changes to it
 */
function getOwnLateDrinks(
  op: Op,
  userID: UserID | undefined,
  heldEntries: Array<SessionEntries | undefined>,
): Record<string, LateDrink> {
  if (!userID) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(getAddedTargets(op, userID)).flatMap(([entryId, target]) => {
      const copies = heldEntries.flatMap(entries => entries?.[entryId] ?? []);
      if (
        copies.some(({deleted}) => deleted) ||
        (copies.at(0)?.target_uid ?? target) !== userID
      ) {
        return [];
      }
      const drink = readDrink(copies.at(-1)) ?? readDrink(op.payload);
      return drink ? [[entryId, drink]] : [];
    }),
  );
}

/** Whether a refusal left drinks of the user's own behind. */
function isLateDrinkRefusal(rejection: SessionOpRejection): boolean {
  return Object.keys(rejection.late_drinks ?? {}).length > 0;
}

/**
 * The late drinks to offer the user now, or `undefined` when there are none.
 * They come one shared session at a time, the one refused first.
 */
function getLateDrinkOffer(
  rejections: SessionOpRejectionList | null | undefined,
): LateDrinkOffer | undefined {
  const refusals = Object.entries(rejections ?? {})
    .filter(([, rejection]) => !!rejection && isLateDrinkRefusal(rejection))
    .sort(([, a], [, b]) => a.at - b.at);
  const sessionId = refusals.at(0)?.[1].sessionId;
  if (!sessionId) {
    return undefined;
  }
  const offered = refusals.filter(
    ([, rejection]) => rejection.sessionId === sessionId,
  );
  return {
    sessionId,
    opIds: offered.map(([opId]) => opId),
    drinks: offered
      .flatMap(([, rejection]) => Object.values(rejection.late_drinks ?? {}))
      .sort((a, b) => a.ts - b.ts),
  };
}

export {
  getAddedTargets,
  getLateDrinkOffer,
  getOwnLateDrinks,
  isLateDrinkRefusal,
};
export type {LateDrinkOffer};
