import type {GroupSharing} from '@libs/GroupStatistics/levels';
import type {TranslationPaths} from '@src/languages/types';

/**
 * What each choice of "What you share" is called, and what it shows of the user
 * (docs/group-statistics.md, 6.2). The settings call the one in force the same.
 */
const SHARING_TEXTS = {
  amounts: {
    title: 'groups.sharing.amounts',
    detail: 'groups.sharing.amountsDetail',
  },
  days: {title: 'groups.sharing.days', detail: 'groups.sharing.daysDetail'},
  nothing: {
    title: 'groups.sharing.nothing',
    detail: 'groups.sharing.nothingDetail',
  },
  month: {title: 'groups.sharing.month', detail: 'groups.sharing.monthDetail'},
} as const satisfies Record<
  GroupSharing,
  {title: TranslationPaths; detail: TranslationPaths}
>;

export default SHARING_TEXTS;
