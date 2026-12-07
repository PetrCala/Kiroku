import type {SubmissionContext} from '@src/types/onyx';

type GetDeviceDetails = () => Pick<
  SubmissionContext,
  'buildNumber' | 'osVersion' | 'deviceModel'
>;

export default GetDeviceDetails;
