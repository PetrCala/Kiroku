import type {
  Group,
  GroupStatisticsFigure,
  GroupStatisticsLevel,
} from '@src/types/onyx';

/** What the user shares in a group, as one of the four choices there are. */
type GroupSharing = GroupStatisticsLevel | 'month' | 'nothing';

/** In the order the screen has them. It opens on the first. */
const ALL_FIGURES = [
  'freeDays',
  'units',
  'sessions',
  'drinks',
] as const satisfies readonly GroupStatisticsFigure[];
const ONLY_FREE_DAYS = [
  'freeDays',
] as const satisfies readonly GroupStatisticsFigure[];

/**
 * What the user shares in this group now. `month` is the month comparison alone,
 * from before there was anything else to choose.
 */
function getGroupSharing(
  group: Pick<Group, 'shares_month' | 'shares_statistics'> | null | undefined,
): GroupSharing {
  return (
    group?.shares_statistics ?? (group?.shares_month ? 'month' : 'nothing')
  );
}

/**
 * The figures somebody who shares this much can choose from. With one there's
 * nothing to choose, and no row of choices.
 */
function getFiguresToChoose(
  sharing: GroupSharing,
): readonly GroupStatisticsFigure[] {
  return sharing === 'amounts' ? ALL_FIGURES : ONLY_FREE_DAYS;
}

export {getFiguresToChoose, getGroupSharing};
export type {GroupSharing};
