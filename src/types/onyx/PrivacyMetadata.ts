import type {Errors, PendingAction, UserID} from './OnyxCommon';

/** A privacy or safety action still on its way to the server, or refused by it. */
type PrivacyActionState = {
  /** Set while the write is queued */
  pendingAction?: PendingAction | null;

  /** Dismissible errors, set when the server refuses the write */
  errors?: Errors | null;

  /** The server accepted the write */
  isConfirmed?: boolean | null;

  /** A setting's value from before the writes still pending */
  valueBeforePending?: boolean | null;
};

/** What the app knows about the privacy and safety writes it has made. */
type PrivacyMetadata = {
  /** "Hide my data from all friends" */
  hideFromAll?: PrivacyActionState | null;

  /** "Hide my data from this friend", keyed by the friend's userID */
  hiddenFrom?: Record<UserID, PrivacyActionState | null> | null;

  /** "Show me friend suggestions" */
  friendSuggestions?: PrivacyActionState | null;

  /** "Suggest me to friends of my friends" */
  hideFromSuggestions?: PrivacyActionState | null;

  /** "Share how you use Kiroku" */
  usageData?: PrivacyActionState | null;

  /** "Clear location history" */
  locationPurge?: PrivacyActionState | null;

  /** Reports, keyed by the reported user's ID */
  reports?: Record<UserID, PrivacyActionState | null> | null;
};

export default PrivacyMetadata;
export type {PrivacyActionState};
