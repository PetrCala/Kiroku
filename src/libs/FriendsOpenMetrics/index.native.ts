import NetInfo from '@react-native-community/netinfo';
import FirebasePerformance from '@libs/Firebase/FirebasePerformance';
import getFriendsOpenTrace from './getFriendsOpenTrace';
import type {FriendsOpenNetwork} from './getFriendsOpenTrace';
import type FriendsOpenMetrics from './types';
import type {
  FriendsOpenDetails,
  FriendsOpenKind,
  FriendsOpenMark,
  FriendsOpenSource,
} from './types';

const TRACE_NAME = 'friends_open';

/**
 * An open that never reports its avatars (nobody to show, or none that load)
 * still ends: the trace goes out with what it has.
 */
const OPEN_CAP_MS = 15000;

type ActiveOpen = {
  id: number;
  source: FriendsOpenSource;
  kind: FriendsOpenKind;
  startedAt: number;
  network?: FriendsOpenNetwork;
  skeletonAt?: number;
  rowsAt?: number;
  avatarsAt?: number;
  requestStartAt: number[];
  requestEndAt: number[];
  details: FriendsOpenDetails;
  capTimer: ReturnType<typeof setTimeout>;
};

let active: ActiveOpen | undefined;
let opensStarted = 0;

/**
 * The phone's connection type, kept from what NetInfo pushes. The app's own
 * network state only knows online or offline, and asking NetInfo at every open
 * would be a call per open; a listener the app's own connectivity provider
 * already shares costs nothing and can be read synchronously.
 */
let connectionType: FriendsOpenNetwork | undefined;
let isTrackingConnection = false;

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function toNetwork(type: string | undefined): FriendsOpenNetwork {
  return type === 'wifi' || type === 'cellular' ? type : 'other';
}

function trackConnectionType(): void {
  if (isTrackingConnection) {
    return;
  }
  isTrackingConnection = true;
  NetInfo.addEventListener(state => {
    connectionType = toNetwork(state.type);
  });
}

function finish(): void {
  const open = active;
  if (!open) {
    return;
  }
  active = undefined;
  clearTimeout(open.capTimer);

  // An open that never showed placeholders or rows has nothing to time: a tap
  // that went nowhere, or an arrival on another tab of the Friends screen.
  if (open.skeletonAt === undefined && open.rowsAt === undefined) {
    return;
  }

  try {
    const {metrics, attributes} = getFriendsOpenTrace({
      source: open.source,
      open: open.kind,
      network: open.network ?? connectionType,
      skeletonAt: open.skeletonAt,
      rowsAt: open.rowsAt,
      avatarsAt: open.avatarsAt,
      requestStartAt: open.requestStartAt,
      requestEndAt: open.requestEndAt,
      details: open.details,
    });
    FirebasePerformance.recordTrace(TRACE_NAME, metrics, attributes).catch(
      () => {
        // Telemetry must never be able to break the screen.
      },
    );
  } catch {
    // Same here, for a synchronous failure.
  }
}

const friendsOpenMetrics: FriendsOpenMetrics = {
  start: (source: FriendsOpenSource) => {
    try {
      if (active) {
        return;
      }
      opensStarted += 1;
      const id = opensStarted;
      active = {
        id,
        source,
        kind: id === 1 ? 'first_in_run' : 'repeat',
        startedAt: now(),
        requestStartAt: [],
        requestEndAt: [],
        details: {},
        capTimer: setTimeout(finish, OPEN_CAP_MS),
      };
      trackConnectionType();
      active.network = connectionType;
    } catch {
      // Telemetry must never be able to break the screen.
    }
  },

  mark: (name: FriendsOpenMark) => {
    try {
      const open = active;
      if (!open) {
        return;
      }
      const at = now() - open.startedAt;
      switch (name) {
        case 'skeleton_committed':
          open.skeletonAt ??= at;
          break;
        case 'rows_committed':
          open.rowsAt ??= at;
          break;
        case 'request_start':
          open.requestStartAt.push(at);
          break;
        case 'request_end':
          // A read that started in an earlier open and settles in this one has
          // no start here, and would skew the timing of this open's own read.
          if (open.requestEndAt.length < open.requestStartAt.length) {
            open.requestEndAt.push(at);
          }
          break;
        case 'avatars_loaded':
          // Avatars are timed from the rows, so they can't finish an open that
          // has none yet.
          if (open.rowsAt === undefined) {
            break;
          }
          open.avatarsAt ??= at;
          // On a first mount the list's effects run before its parents', which
          // stamp the read and what released the list. Finishing on the next
          // tick lets those land in the same commit first.
          setTimeout(() => {
            if (active === open) {
              finish();
            }
          }, 0);
          break;
        default:
          break;
      }
    } catch {
      // Telemetry must never be able to break the screen.
    }
  },

  setAttributes: (details: FriendsOpenDetails) => {
    try {
      if (active) {
        // A field passed as `undefined` leaves the earlier value alone.
        const given = Object.fromEntries(
          Object.entries(details).filter(([, value]) => value !== undefined),
        );
        // What released the list is the first thing that did.
        if (active.details.released_by) {
          delete given.released_by;
        }
        active.details = {...active.details, ...given};
      }
    } catch {
      // Telemetry must never be able to break the screen.
    }
  },

  end: () => {
    try {
      finish();
    } catch {
      // Telemetry must never be able to break the screen.
    }
  },
};

export type {
  FriendsOpenSource,
  FriendsOpenMark,
  FriendsOpenReleasedBy,
  FriendsOpenKind,
  FriendsOpenSavedList,
  FriendsOpenDetails,
} from './types';
export default friendsOpenMetrics;
