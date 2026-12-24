import type {ErrorKey} from '@src/ERRORS';
import type {Timestamp} from './OnyxCommon';

/** A write the server refused, which the user hasn't been told about yet */
type RefusedWrite = {
  /** What to tell them, from the write's `refusalError` */
  error: ErrorKey;

  /** When the refusal arrived (ms, on this device's clock) */
  at: Timestamp;
};

/** The refusals the user hasn't been told about, by request id */
type RefusedWriteList = Record<string, RefusedWrite>;

export default RefusedWrite;
export type {RefusedWriteList};
