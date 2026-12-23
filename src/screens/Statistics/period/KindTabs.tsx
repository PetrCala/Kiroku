import React from 'react';
import PeriodTabs from '@components/Statistics/period/PeriodTabs';
import useLocalize from '@hooks/useLocalize';
import type {PeriodKind} from '@libs/Statistics/ledger';
import {PERIOD_KINDS} from './periodKinds';

type KindTabsProps = {
  selected: PeriodKind;
  onSelect: (kind: PeriodKind) => void;
};

/** Week, Month, 6 months, Year and All. */
function KindTabs({selected, onSelect}: KindTabsProps) {
  const {translate} = useLocalize();

  return (
    <PeriodTabs
      tabs={PERIOD_KINDS.map(kind => ({
        kind,
        text: translate(`periodStatistics.kinds.${kind}`),
      }))}
      selected={selected}
      onSelect={onSelect}
      accessibilityLabel={translate('periodStatistics.kinds.label')}
    />
  );
}

KindTabs.displayName = 'KindTabs';

export default KindTabs;
