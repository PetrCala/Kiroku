import type {SubmissionContext} from '@src/types/onyx';

type SubmitFeedbackParams = {
  text: string;
  context: SubmissionContext;
};

export default SubmitFeedbackParams;
