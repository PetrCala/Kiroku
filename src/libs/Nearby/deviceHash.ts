import {CryptoDigestAlgorithm, digestStringAsync} from 'expo-crypto';
import * as Device from '@userActions/Device';

/**
 * This device as the preferences name it (`nearby_device`): the SHA-256 of its
 * id. The preferences reach every device of the account, and with the id itself
 * another one could pose as this phone. Requests carry the id.
 *
 * Worked out once and kept in memory, shaped as a `useSyncExternalStore` source.
 */

/** Undefined until it's worked out, and null when it couldn't be. */
let deviceHash: string | null | undefined;
let loading: Promise<string | null> | undefined;
const listeners = new Set<() => void>();

async function workOutDeviceHash(): Promise<string | null> {
  try {
    const deviceID = await Device.getDeviceID();
    if (!deviceID) {
      return null;
    }
    const hash = await digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      deviceID,
    );
    return hash.toLowerCase();
  } catch {
    // Browsers have no crypto on a page that isn't secure.
    return null;
  }
}

/** Work it out, or hand over what there is. Never rejects. */
function loadDeviceHash(): Promise<string | null> {
  if (deviceHash) {
    return Promise.resolve(deviceHash);
  }
  loading ??= workOutDeviceHash().then(hash => {
    loading = undefined;
    if (hash !== deviceHash) {
      deviceHash = hash;
      listeners.forEach(listener => listener());
    }
    return hash;
  });
  return loading;
}

function getDeviceHash(): string | null | undefined {
  return deviceHash;
}

function subscribeToDeviceHash(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {getDeviceHash, loadDeviceHash, subscribeToDeviceHash};
