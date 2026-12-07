import getPlatform from '@libs/getPlatform';
import BaseLocaleListener from '@libs/Localize/LocaleListener/BaseLocaleListener';
import type {SubmissionContext} from '@src/types/onyx';
import pkg from '../../../package.json';
import getDeviceDetails from './getDeviceDetails';

/**
 * Snapshot of the app and device, taken when a feedback or bug report is
 * submitted. The request can wait in the offline queue across an app update, so
 * these must not be read at send time.
 */
function getSubmissionContext(): SubmissionContext {
  return {
    appVersion: pkg.version,
    platform: getPlatform().toLowerCase(),
    locale: BaseLocaleListener.getPreferredLocale(),
    ...getDeviceDetails(),
  };
}

export default getSubmissionContext;
