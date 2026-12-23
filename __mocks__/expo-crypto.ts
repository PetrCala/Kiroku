import {createHash, randomBytes} from 'crypto';

/** The parts of expo-crypto the app uses, on Node's crypto: no native module. */
const CryptoDigestAlgorithm = {SHA256: 'SHA-256'} as const;

function digestStringAsync(_algorithm: string, data: string): Promise<string> {
  return Promise.resolve(createHash('sha256').update(data).digest('hex'));
}

function getRandomBytes(byteCount: number): Uint8Array {
  return new Uint8Array(randomBytes(byteCount));
}

export {CryptoDigestAlgorithm, digestStringAsync, getRandomBytes};
