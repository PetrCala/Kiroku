import type {PeriodKind} from '@libs/Statistics/ledger';
import type {StatisticsFilters} from '@src/types/onyx';

/*
 * Apart from `navigation.ts`, because the screen shows them before the rest of
 * its code is loaded. Nothing in here may import the ledger, except its types.
 */

const PERIOD_KINDS = ['week', 'month', 'halfYear', 'year', 'all'] as const;

/** The stored range of the old screen, so that the choice carries over. */
const PRESET_BY_KIND = {
  week: 'W',
  month: 'M',
  halfYear: '6M',
  year: 'Y',
  all: 'All',
} as const satisfies Record<PeriodKind, StatisticsFilters['preset']>;

function getKindOfPreset(
  preset: StatisticsFilters['preset'] | undefined,
): PeriodKind {
  return PERIOD_KINDS.find(kind => PRESET_BY_KIND[kind] === preset) ?? 'month';
}

export {getKindOfPreset, PERIOD_KINDS, PRESET_BY_KIND};
