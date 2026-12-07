import {getOSAndName} from '@libs/common/Device';
import type GetDeviceDetails from './types';

// What the untyped user-agent parser behind `getOSAndName` returns. Its
// `deviceName` is the browser's name and `deviceVersion` the browser's version.
type UserAgentDetails = {
  os?: string;
  osVersion?: string;
  deviceName?: string;
  deviceVersion?: string;
};

// A browser exposes no hardware model, and the browser is what a web bug
// depends on, so it takes the model's place.
const getDeviceDetails: GetDeviceDetails = () => {
  const {os, osVersion, deviceName, deviceVersion} =
    getOSAndName() as UserAgentDetails;
  return {
    osVersion: [os, osVersion].filter(Boolean).join(' '),
    deviceModel: [deviceName, deviceVersion].filter(Boolean).join(' '),
  };
};

export default getDeviceDetails;
