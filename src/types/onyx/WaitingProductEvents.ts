import type {Timestamp, UserID} from './OnyxCommon';

/** One product event on its way to the server */
type WaitingProductEvent = {
  /** Random, made on this device, so that an event sent twice counts once */
  id: string;

  /** Name of the event, from the list in `libs/ProductEvents/events` */
  name: string;

  /** When it happened, by this device's clock (ms) */
  at: Timestamp;

  /** The properties the list gives this event */
  props: Record<string, string | number>;
};

/**
 * Product events that haven't reached the server. Cleared on sign-out (it's not
 * in `KEYS_TO_PRESERVE`), and it names its account besides, so that one person's
 * events can't leave under another's login.
 */
type WaitingProductEvents = {
  /** The account the events belong to */
  accountID: UserID;

  /** The events, oldest first */
  events: WaitingProductEvent[];
};

export default WaitingProductEvents;
export type {WaitingProductEvent};
