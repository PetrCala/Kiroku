import {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {PeriodKind} from '@libs/Statistics/ledger';
import Statistics from '@userActions/Statistics';
import ONYXKEYS from '@src/ONYXKEYS';
import {getKindOfPreset, PRESET_BY_KIND} from './periodKinds';

/**
 * Which kind of period is on screen, remembered from one visit to the next.
 * A hook of its own, so that the stored choice coming back a moment after a tap
 * doesn't count as a change and draw every card a second time.
 */
function usePeriodKind(): {
  kind: PeriodKind;
  selectKind: (kind: PeriodKind) => void;
  isLoading: boolean;
} {
  const [filters, {status}] = useOnyx(ONYXKEYS.STATISTICS_FILTERS);
  const [chosenKind, setChosenKind] = useState<PeriodKind>();

  const selectKind = (next: PeriodKind) => {
    setChosenKind(next);
    Statistics.setFilters({preset: PRESET_BY_KIND[next]});
  };

  return {
    kind: chosenKind ?? getKindOfPreset(filters?.preset),
    selectKind,
    isLoading: status === 'loading',
  };
}

export default usePeriodKind;
