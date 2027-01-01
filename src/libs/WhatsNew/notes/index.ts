import type {ReleaseNotes} from '@libs/WhatsNew/types';
import v105 from './1.0.5';
import v106 from './1.0.6';
import v107 from './1.0.7';

/**
 * The notes of every version that has them, newest first. A file that isn't
 * listed here fails the tests, and so does one over the limits in
 * docs/whats-new.md, 5.2.
 */
const RELEASE_NOTES: readonly ReleaseNotes[] = [v107, v106, v105];

export default RELEASE_NOTES;
