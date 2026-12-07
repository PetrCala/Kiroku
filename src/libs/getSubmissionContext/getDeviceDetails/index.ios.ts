import DeviceInfo from 'react-native-device-info';
import type GetDeviceDetails from './types';

// `getDeviceId` is the model identifier (`iPhone17,1`), shared by every device
// of that model. `getModel` maps it through a table that lags new hardware, and
// `getDeviceName` is the user's own label for the phone, so neither is used.
const getDeviceDetails: GetDeviceDetails = () => ({
  buildNumber: DeviceInfo.getBuildNumber(),
  osVersion: DeviceInfo.getSystemVersion(),
  deviceModel: DeviceInfo.getDeviceId(),
});

export default getDeviceDetails;
