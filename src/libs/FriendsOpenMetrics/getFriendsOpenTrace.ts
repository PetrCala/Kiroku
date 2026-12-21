import type {
  FriendsOpenDetails,
  FriendsOpenKind,
  FriendsOpenSource,
} from './types';

/** The connection type of the phone, from NetInfo. */
type FriendsOpenNetwork = 'wifi' | 'cellular' | 'other';

/**
 * Everything one open measured. Times are milliseconds since `start`, and a
 * mark that never came is `undefined`.
 */
type FriendsOpenRecord = {
  source: FriendsOpenSource;
  open: FriendsOpenKind;
  network?: FriendsOpenNetwork;
  skeletonAt?: number;
  rowsAt?: number;
  avatarsAt?: number;
  /** One entry per `request_start` / `request_end`, in the order they came. */
  requestStartAt: readonly number[];
  requestEndAt: readonly number[];
  /** Set by the screen; wins over `open`. */
  details: FriendsOpenDetails;
};

type FriendsOpenTrace = {
  metrics: Record<string, number>;
  attributes: Record<string, string>;
};

function isTime(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function isCount(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

/**
 * Turn one open into Firebase Performance metrics (integers, ms unless noted)
 * and attributes (strings, at most 5). A metric whose marks are missing is left
 * out, which is how a slow open names its culprit. Exported for tests.
 *
 * - `tap_to_skeleton_ms`: start to the placeholders.
 * - `tap_to_request_ms`: start to the first batch read.
 * - `request_ms`: the first batch read, start to settle.
 * - `batch_reads`: batch reads started (a count).
 * - `tap_to_rows_ms`: start to the first real rows.
 * - `rows_to_avatars_ms`: first rows to the first screenful of avatars.
 * - `friends`, `saved_list_age_min`: counts the screen reported.
 */
function getFriendsOpenTrace(record: FriendsOpenRecord): FriendsOpenTrace {
  const metrics: Record<string, number> = {};
  const attributes: Record<string, string> = {};
  const {details} = record;

  if (isTime(record.skeletonAt)) {
    metrics.tap_to_skeleton_ms = Math.round(record.skeletonAt);
  }

  const [firstStart] = record.requestStartAt;
  const [firstEnd] = record.requestEndAt;
  if (isTime(firstStart)) {
    metrics.tap_to_request_ms = Math.round(firstStart);
  }
  if (isTime(firstStart) && isTime(firstEnd) && firstEnd >= firstStart) {
    metrics.request_ms = Math.round(firstEnd - firstStart);
  }
  metrics.batch_reads = record.requestStartAt.length;

  if (isTime(record.rowsAt)) {
    metrics.tap_to_rows_ms = Math.round(record.rowsAt);
  }
  if (
    isTime(record.rowsAt) &&
    isTime(record.avatarsAt) &&
    record.avatarsAt >= record.rowsAt
  ) {
    metrics.rows_to_avatars_ms = Math.round(record.avatarsAt - record.rowsAt);
  }
  if (isCount(details.friends)) {
    metrics.friends = Math.round(details.friends);
  }
  if (isCount(details.saved_list_age_min)) {
    metrics.saved_list_age_min = Math.round(details.saved_list_age_min);
  }

  attributes.source = record.source;
  attributes.open = details.open ?? record.open;
  if (details.saved_list) {
    attributes.saved_list = details.saved_list;
  }
  if (details.released_by) {
    attributes.released_by = details.released_by;
  }
  if (record.network) {
    attributes.network = record.network;
  }

  return {metrics, attributes};
}

export default getFriendsOpenTrace;
export type {FriendsOpenRecord, FriendsOpenNetwork, FriendsOpenTrace};
