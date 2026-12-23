type RegisterPushDeviceParams = {
  /** FCM registration token for this install */
  token: string;

  /**
   * Push platform; kiroku-api accepts `ios` and `android`. Not named `platform`:
   * `HttpUtils` strips that key from kiroku-api bodies.
   */
  devicePlatform: 'ios' | 'android';

  /** Persisted device identifier (ONYXKEYS.DEVICE_ID) */
  deviceID: string;

  /** App locale, the server's fallback for the notification language */
  locale?: string;
};

export default RegisterPushDeviceParams;
