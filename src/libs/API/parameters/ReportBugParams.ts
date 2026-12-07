import type {SubmissionContext} from '@src/types/onyx';

type ReportBugParams = {
  text: string;
  context: SubmissionContext;
};

export default ReportBugParams;
