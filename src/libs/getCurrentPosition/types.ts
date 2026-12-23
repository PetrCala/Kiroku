/** One reading of where the device is, as the system gave it. */
type DevicePosition = {
  /** Degrees north */
  latitude: number;

  /** Degrees east */
  longitude: number;

  /** How far off the reading may be, in metres. Absent when not reported. */
  accuracy?: number;

  /** When it was taken (ms) */
  timestamp: number;

  /** Android marks a position made up by another app */
  isMocked: boolean;
};

/**
 * Read the position once, or null when there is no answer in time, no access or
 * no such thing on this device. Never rejects and never asks for permission:
 * check it first.
 */
type GetCurrentPosition = () => Promise<DevicePosition | null>;

export type {DevicePosition, GetCurrentPosition};
