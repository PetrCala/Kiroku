import DeviceInfo from 'react-native-device-info';
import type GetDeviceDetails from './types';

// `getDeviceId` is the board name on Android, so the model comes from
// `getModel`. Many model codes (`SM-S911B`) need the manufacturer to be read.
const getDeviceDetails: GetDeviceDetails = () => ({
  buildNumber: DeviceInfo.getBuildNumber(),
  osVersion: DeviceInfo.getSystemVersion(),
  deviceModel: `${DeviceInfo.getManufacturerSync()} ${DeviceInfo.getModel()}`,
});

export default getDeviceDetails;
