import React, {useCallback, useState} from 'react';
import {View} from 'react-native';
import useLocalize from '@hooks/useLocalize';
import useStatsContext from '@hooks/useStatsContext';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import DateSelectorModal from '@components/DateSelectorModal';
import type {RangePreset} from '@components/StatsContextProvider/types';
import ComparisonToggle from './ComparisonToggle';
import DrinkTypeChipRow from './DrinkTypeChipRow';
import RangeSegmentedControl from './RangeSegmentedControl';
import SessionTypeToggle from './SessionTypeToggle';
import StatsRangeNavigator from './StatsRangeNavigator';

type StatsFilterToolbarProps = {
  /**
   * Whether to show the drink-type chip row. The Overview tab opts out
   * because it reports total-alcohol only (drink-type slicing lives in the
   * Breakdown tab).
   */
  showDrinkTypeFilter?: boolean;

  /**
   * Whether to show the "Live only" toggle (sits under the Compare button).
   * Only the Patterns tab opts in, since `liveOnly` only filters that tab's
   * timing charts.
   */
  showSessionTypeToggle?: boolean;
};

function StatsFilterToolbar({
  showDrinkTypeFilter = true,
  showSessionTypeToggle = false,
}: StatsFilterToolbarProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {
    range,
    setRange,
    goToPreviousPeriod,
    goToNextPeriod,
    goToLatest,
    revertFromCustom,
    comparison,
    setComparison,
    drinkTypeFilter,
    setDrinkTypeFilter,
  } = useStatsContext();

  const [pickerOpen, setPickerOpen] = useState(false);
  const today = useToday();

  const handleRangeChange = useCallback(
    (next: RangePreset) => {
      if (next === 'Custom') {
        setPickerOpen(true);
        return;
      }
      setRange({preset: next});
    },
    [setRange],
  );

  return (
    <View style={styles.statsFilterToolbar}>
      <View style={styles.statsFilterToolbarRow}>
        <View style={styles.flex1}>
          <RangeSegmentedControl
            value={range.preset}
            onChange={handleRangeChange}
          />
        </View>
        <View style={styles.statsFilterToolbarToggles}>
          <ComparisonToggle value={comparison} onChange={setComparison} />
          {showSessionTypeToggle ? <SessionTypeToggle /> : null}
        </View>
      </View>
      <StatsRangeNavigator
        range={range}
        onPrev={goToPreviousPeriod}
        onNext={goToNextPeriod}
        onJumpToLatest={goToLatest}
        onRevert={revertFromCustom}
        onPressLabel={() => setPickerOpen(true)}
      />
      {showDrinkTypeFilter ? (
        <DrinkTypeChipRow
          value={drinkTypeFilter}
          onChange={setDrinkTypeFilter}
        />
      ) : null}
      <DateSelectorModal
        mode="range"
        isVisible={pickerOpen}
        title={translate('statistics.filters.customRange.title')}
        applyText={translate('statistics.filters.customRange.apply')}
        cancelText={translate('statistics.filters.customRange.cancel')}
        maxDate={new Date(today)}
        initialStart={range.start}
        initialEnd={range.end}
        onCancel={() => setPickerOpen(false)}
        onApply={(start, end) => {
          setRange({preset: 'Custom', start, end});
          setPickerOpen(false);
        }}
      />
    </View>
  );
}

StatsFilterToolbar.displayName = 'StatsFilterToolbar';

export {default as StatsFilterToolbarSkeleton} from './StatsFilterToolbarSkeleton';

export default StatsFilterToolbar;
