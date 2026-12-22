import type {OnyxUpdate} from 'react-native-onyx';
import type Response from './Response';

/** Model of onyx requests sent to the API */
type OnyxData = {
  /** Onyx instructions that are executed after getting response from server with jsonCode === 200 */
  successData?: OnyxUpdate[];

  /** Onyx instructions that are executed after getting response from server with jsonCode !== 200 */
  failureData?: OnyxUpdate[];

  /** Onyx instructions that are executed after getting any response from server */
  finallyData?: OnyxUpdate[];

  /** Onyx instructions that are executed before request is made to the server */
  optimisticData?: OnyxUpdate[];

  /**
   * Onyx instructions re-applied on top of a read's response whenever one
   * lands while this write is still queued or in flight. A read's answer is
   * merged as soon as it arrives, so without this it can carry the server's
   * copy from before the write and undo the write's optimistic data. Only the
   * updates whose key the read's response writes are re-applied. Persisted
   * with the request.
   */
  rebaseData?: OnyxUpdate[];
};

/** HTTP request method names */
type RequestType = 'get' | 'post' | 'delete';

/** Model of overall requests sent to the API */
type RequestData = {
  /** Name of the API command */
  command: string;

  /** Command name for logging purposes */
  commandName?: string;

  /** Additional parameters that can be sent with the request */
  data?: Record<string, unknown>;

  /** The HTTP request method name */
  type?: RequestType;

  /** Whether the app should connect to the secure API endpoints */
  shouldUseSecure?: boolean;

  /** Onyx instructions that are executed after getting response from server with jsonCode === 200 */
  successData?: OnyxUpdate[];

  /** Onyx instructions that are executed after getting response from server with jsonCode !== 200 */
  failureData?: OnyxUpdate[];

  /** Onyx instructions that are executed after getting any response from server */
  finallyData?: OnyxUpdate[];

  /** Promise resolve handler */
  resolve?: (value: Response) => void;

  /** Promise reject handler */
  reject?: (value?: unknown) => void;

  /** Whether the app should skip the web proxy to connect to API endpoints */
  shouldSkipWebProxy?: boolean;

  /**
   * Whether the request is initiated offline.
   *
   * This field is used to indicate if the app initiates the request while offline.
   */
  initiatedOffline?: boolean;

  /** The unique ID of the request */
  requestID?: number;
};

/**
 * Represents the possible actions to take in case of a conflict in the request queue.
 */
type ConflictData =
  | ConflictRequestReplace
  | ConflictRequestDelete
  | ConflictRequestPush
  | ConflictRequestNoAction;

/**
 * Model of a conflict request that has to be replaced in the request queue.
 */
type ConflictRequestReplace = {
  /**
   * The action to take in case of a conflict.
   */
  type: 'replace';

  /**
   * The index of the request in the queue to update.
   */
  index: number;

  /**
   * The new request to replace the existing request in the queue.
   */
  request?: Request;
};

/**
 * Model of a conflict request that needs to be deleted from the request queue.
 */
type ConflictRequestDelete = {
  /**
   * The action to take in case of a conflict.
   */
  type: 'delete';

  /**
   * The indices of the requests in the queue that are to be deleted.
   */
  indices: number[];

  /**
   * A flag to mark if the new request should be pushed into the queue after deleting the conflicting requests.
   */
  pushNewRequest: boolean;

  /**
   * The next action to execute after the current conflict is resolved.
   */
  nextAction?: ConflictData;
};

/**
 * Model of a conflict request that has to be enqueued at the end of request queue.
 */
type ConflictRequestPush = {
  /**
   * The action to take in case of a conflict.
   */
  type: 'push';
};

/**
 * Model of a conflict request that does not need to be updated or saved in the request queue.
 */
type ConflictRequestNoAction = {
  /**
   * The action to take in case of a conflict.
   */
  type: 'noAction';
};

/**
 * An object that has the request and the action to take in case of a conflict.
 */
type ConflictActionData = {
  /**
   * The action to take in case of a conflict.
   */
  conflictAction: ConflictData;
};

/**
 * An object that describes how a new write request can identify any queued requests that may conflict with or be undone by the new request,
 * and how to resolve those conflicts.
 */
type RequestConflictResolver = {
  /**
   * A function that checks if a new request conflicts with any existing requests in the queue.
   * `newRequest` is the request being added, with its idempotency key, so a resolver can
   * coalesce it into a queued request (see `RequestConflictUtils`).
   */
  checkAndFixConflictingRequest?: (
    persistedRequest: Request[],
    newRequest: Request,
  ) => ConflictActionData;

  /**
   * A boolean flag to mark a request as persisting into Onyx, if set to true it means when Onyx loads
   * the ongoing request, it will be removed from the persisted request queue.
   */
  persistWhenOngoing?: boolean;

  /**
   * Set on a request the server may have seen: one that failed and was added back into the queue, and the stored copy of
   * the one being sent. Such a request is never merged into.
   */
  isRollbacked?: boolean;
};

/** Model of requests sent to the API */
type Request = RequestData & OnyxData & RequestConflictResolver;

/**
 * An object used to describe how a request can be paginated.
 */
type PaginationConfig = {
  /**
   * The ID of the resource we're trying to paginate (i.e: the reportID in the case of paginating reportActions).
   */
  resourceID: string;

  /**
   * The ID used as a cursor/offset when making a paginated request.
   */
  cursorID?: string | null;
};

/**
 * A paginated request object.
 */
type PaginatedRequest = Request &
  PaginationConfig & {
    /**
     * A boolean flag to mark a request as Paginated.
     */
    isPaginated: true;
  };

export default Request;
export type {
  OnyxData,
  RequestType,
  PaginationConfig,
  PaginatedRequest,
  RequestConflictResolver,
  ConflictActionData,
  ConflictData,
};
