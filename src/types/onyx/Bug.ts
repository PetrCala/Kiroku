import type {Timestamp, UserID} from './OnyxCommon';
import type SubmissionContext from './SubmissionContext';

/** A bug unique identifier */
type BugId = string;

/** A bug model */
type Bug = {
  /** Time when the bug was submitted */
  submit_time: Timestamp;

  /** Explanation of the bug */
  text: string;

  /** ID of the user that submitted the bug */
  user_id: UserID;

  /** App and device details. Absent on older submissions */
  context?: SubmissionContext;
};

/** A collection of bugs, mapping bug IDs to the bug content */
type BugList = Record<BugId, Bug>;

export default Bug;
export type {BugList, BugId};
