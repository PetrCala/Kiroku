import type {TranslationPaths} from '@src/languages/types';
import type {GroupSessionErrorKind} from './actions/GroupSession';

/**
 * What to tell the user for each way a group call can fail. A type, so a new
 * kind of failure can't be added without a text.
 */
const GROUP_ERROR_TEXT_PATHS: Record<GroupSessionErrorKind, TranslationPaths> =
  {
    not_found: 'groups.error.notFound',
    not_allowed: 'groups.error.notAllowed',
    full: 'groups.error.full',
    too_many_groups: 'groups.error.tooManyGroups',
    // A screen that can offer more shows the limit's sheet instead.
    plus_limit: 'groups.error.tooManyGroups',
    not_sharing: 'groups.error.notSharing',
    session_not_live: 'groups.error.sessionNotLive',
    leave_current_required: 'sharedSessionOps.leaveCurrentRequired',
    leave_joined_required: 'joinedSession.error.leaveToShare',
    conflict: 'groups.error.conflict',
    profanity: 'groups.error.profanity',
    invalid: 'groups.error.invalid',
    rate_limited: 'groups.error.rateLimited',
    offline: 'groups.error.offline',
    still_saving: 'groups.error.stillSaving',
    unknown: 'groups.error.generic',
  };

/**
 * The text for a failed group call.
 *
 * @param fallback - what to say instead of "Something went wrong" when the
 *   reason isn't known, for a screen that can name what failed ("Couldn't
 *   create the crew")
 */
function getGroupErrorTextPath(
  kind: GroupSessionErrorKind,
  fallback?: TranslationPaths,
): TranslationPaths {
  return kind === 'unknown' && fallback
    ? fallback
    : GROUP_ERROR_TEXT_PATHS[kind];
}

export default getGroupErrorTextPath;
