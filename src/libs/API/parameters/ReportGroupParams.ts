import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {GroupID} from '@src/types/onyx';

/** Params for `POST /v1/groups/:id/report`. */
type ReportGroupParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** What's wrong with it. */
  reason: ValueOf<typeof CONST.REPORT.REASON>;

  /** Anything the person added. */
  description?: string;
};

export default ReportGroupParams;
