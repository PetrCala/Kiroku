import type {ReleaseNotes} from '@libs/WhatsNew/types';
import v105 from './1.0.5';
import v106 from './1.0.6';
import v107 from './1.0.7';

/**
 * The notes of every version that has them, newest first. A file that isn't
 * listed here fails the tests, and so does one over the limits in
 * docs/whats-new.md, 5.2.
 */
// THROWAWAY, never merge: a new "big release" every ten minutes, so that the
// screen can be seen again. All of them are older than any real version.
const TEN_MINUTES = Math.floor(Date.now() / 600_000);
const TEST_NOTES: ReleaseNotes = {
  ...v106,
  version: `0.${Math.floor(TEN_MINUTES / 144) % 10_000}.${TEN_MINUTES % 144}`,
  opens: true,
};

const RELEASE_NOTES: readonly ReleaseNotes[] = [TEST_NOTES, v107, v106, v105];

export default RELEASE_NOTES;
