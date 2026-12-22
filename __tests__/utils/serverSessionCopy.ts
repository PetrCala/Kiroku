import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** What kiroku-api copies from the shared session (`PROJECTED_META_KEYS`). */
const PROJECTED_META_KEYS = [
  'schema_version',
  'name',
  'start_time',
  'end_time',
  'ongoing',
  'timezone',
  'auto_closed',
  'photos',
] as const;

/**
 * A member's own copy of a shared session, as kiroku-api builds it
 * (`buildProjection`): some of the meta, and the drinks that are theirs.
 *
 * It says nothing about the people in the session: not who the host is
 * (`admin_uid`), nor whether members may invite. Build the fixtures of tests
 * that read such a copy with this, so that they can't rely on more than the app
 * gets.
 */
function serverSessionCopy(
  id: DrinkingSessionId,
  shared: SharedSession,
  userID: UserID,
): DrinkingSession {
  const meta = Object.fromEntries(
    PROJECTED_META_KEYS.filter(key => shared[key] !== undefined).map(key => [
      key,
      shared[key],
    ]),
  );
  const entries = Object.fromEntries(
    Object.entries(shared.entries ?? {}).filter(
      ([, entry]) => entry?.target_uid === userID,
    ),
  );
  return {
    ...meta,
    id,
    type: CONST.SESSION.TYPES.LIVE,
    shared: true,
    ...(Object.keys(entries).length > 0 ? {entries} : {}),
  } as DrinkingSession;
}

export default serverSessionCopy;
