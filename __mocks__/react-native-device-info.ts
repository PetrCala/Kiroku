// Jest picks this up automatically for `react-native-device-info` (it sits next
// to node_modules), so it has to export the module surface itself.

const getUniqueId = jest.fn(() => Promise.resolve('unique-id'));

// generateDeviceID (reached via actions/Device) reads the model id at import.
const getDeviceId = jest.fn(() => 'device-model');

// Read by getSubmissionContext when feedback or a bug is submitted.
const getBuildNumber = jest.fn(() => '10');
const getSystemVersion = jest.fn(() => '18.1');
const getModel = jest.fn(() => 'Model');
const getManufacturerSync = jest.fn(() => 'Maker');

const deviceInfo = {
  getUniqueId,
  getDeviceId,
  getBuildNumber,
  getSystemVersion,
  getModel,
  getManufacturerSync,
};

export {
  getUniqueId,
  getDeviceId,
  getBuildNumber,
  getSystemVersion,
  getModel,
  getManufacturerSync,
};
export default deviceInfo;
