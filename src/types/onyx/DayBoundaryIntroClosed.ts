import type {Timestamp} from './OnyxCommon';

/** The popup about the start of the day, closed without a choice on this device. */
type DayBoundaryIntroClosed = {
  /** When it was last closed (ms) */
  at?: Timestamp;

  /** How many times it was */
  count?: number;
};

export default DayBoundaryIntroClosed;
