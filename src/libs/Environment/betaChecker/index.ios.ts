import DeviceInfo from 'react-native-device-info';
import type IsBetaBuild from './types';

/**
 * Whether this is a TestFlight install. `react-native-device-info` reads the
 * App Store receipt: a TestFlight install carries a sandbox receipt and
 * reports "TestFlight", an App Store install reports "AppStore", and ad-hoc
 * and simulator builds report "Other". Never rejects, so `getEnvironment()`
 * always settles.
 */
function isBetaBuild(): IsBetaBuild {
  return DeviceInfo.getInstallerPackageName()
    .then(installer => installer === 'TestFlight')
    .catch(() => false);
}

export default {
  isBetaBuild,
};
