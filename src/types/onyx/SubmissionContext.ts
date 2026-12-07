/**
 * App and device details sent with a feedback or bug submission, so triage can
 * tell which build produced it. It holds no user or device identifier.
 */
type SubmissionContext = {
  /** Version of the JS bundle, e.g. `1.0.2-10` */
  appVersion?: string;

  /** Build number of the native binary. Absent on web */
  buildNumber?: string;

  /** `ios`, `android` or `web` */
  platform?: string;

  /** OS version. On web it carries the OS name too */
  osVersion?: string;

  /** Hardware model. On web, the browser and its version */
  deviceModel?: string;

  /** The app's display language */
  locale?: string;
};

export default SubmissionContext;
