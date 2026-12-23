import type {GroupMonthsState} from '@hooks/useGroupMonths';

/**
 * What the comparison has to show (docs/groups.md, 6.3):
 * - `hidden`: the user hides their data from all friends, which takes them out
 *   of every comparison.
 * - `offer`: they haven't said yes here, so there's no number yet.
 * - `rows`: everybody who compares.
 * - `loading`, `offline`, `failed`: the rows are on their way, or didn't come.
 */
type GroupMonthContent =
  'hidden' | 'offer' | 'rows' | 'loading' | 'offline' | 'failed';

/** What was loaded last beats a read that failed after it. */
function getGroupMonthContent(
  {months, isSharing, errorKind}: GroupMonthsState,
  isHiddenFromAll: boolean,
): GroupMonthContent {
  if (isHiddenFromAll) {
    return 'hidden';
  }
  if (!isSharing) {
    return 'offer';
  }
  if (months) {
    return 'rows';
  }
  if (!errorKind) {
    return 'loading';
  }
  return errorKind === 'offline' ? 'offline' : 'failed';
}

export default getGroupMonthContent;
export type {GroupMonthContent};
