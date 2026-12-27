import React from 'react';
import {AccessibilityInfo, View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import StepButton from '@components/StepButton';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {formatDayStartHour} from '@libs/DayBoundaryPreview';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import type {DayStartHour} from '@src/types/onyx/Preferences';

type DayBoundaryPickerProps = {
  /** The chosen hour */
  hour: DayStartHour;

  /** Another hour was chosen */
  onChange: (hour: DayStartHour) => void;
};

/**
 * The hour the day starts at, between a minus and a plus. Holding a button goes
 * on, and at the ends of the range it goes quiet. The label gives way to the
 * hour: with large text on a narrow phone it takes more lines.
 */
function DayBoundaryPicker({hour, onChange}: DayBoundaryPickerProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const getStep = (steps: number) => {
    const next = CONST.DAY_BOUNDARY.HOURS.find(item => item === hour + steps);
    if (next === undefined) {
      return undefined;
    }
    return () => {
      onChange(next);
      // iOS has no live regions, so the new hour has to be said.
      if (getPlatform() === CONST.PLATFORM.IOS) {
        AccessibilityInfo.announceForAccessibility(formatDayStartHour(next));
      }
    };
  };

  return (
    <View style={styles.dayBoundaryPicker}>
      <Text style={styles.dayBoundaryPickerLabel}>
        {translate('dayBoundary.pickerLabel')}
      </Text>
      <StepButton
        icon={KirokuIcons.Minus}
        accessibilityLabel={translate('dayBoundary.earlier')}
        onStep={getStep(-1)}
        testID="day-boundary-picker-less"
      />
      <Text
        style={styles.dayBoundaryPickerValue}
        accessibilityLiveRegion="polite"
        testID="day-boundary-picker-value">
        {formatDayStartHour(hour)}
      </Text>
      <StepButton
        icon={KirokuIcons.Plus}
        accessibilityLabel={translate('dayBoundary.later')}
        onStep={getStep(1)}
        testID="day-boundary-picker-more"
      />
    </View>
  );
}

DayBoundaryPicker.displayName = 'DayBoundaryPicker';

export default DayBoundaryPicker;
