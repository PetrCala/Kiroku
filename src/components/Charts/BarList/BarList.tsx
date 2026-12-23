import {View} from 'react-native';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';

type BarListItem = {
  label: string;
  value: number;
};

type BarListProps = {
  items: BarListItem[];
  accessibilityLabel: string;
  /** Formats the trailing value. Defaults to a trimmed number. */
  formatValue?: (value: number) => string;
  /** Bar fill color. Defaults to the theme accent. */
  barColor?: string;
  /** Width of the leading label column. Widen it for longer labels. */
  labelWidth?: number;
  isLoading?: boolean;
};

const ROW_HEIGHT = 22;
const DEFAULT_LABEL_WIDTH = 36;

function defaultFormat(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * Compact horizontal labeled-bar list — a mobile-friendly alternative to a
 * dense table. Each row is `label … ▮▮▮ value`, the bar scaled to the largest
 * value in the set. Rows with value 0 still render their label and a `0`, so
 * an empty sub-period reads as "nothing here" rather than vanishing.
 */
function BarList({
  items,
  accessibilityLabel,
  formatValue = defaultFormat,
  barColor,
  labelWidth = DEFAULT_LABEL_WIDTH,
  isLoading,
}: BarListProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const fill = barColor ?? theme.appColor;

  if (isLoading) {
    return (
      <View
        accessibilityLabel={accessibilityLabel}
        style={StyleUtils.getHeight(
          items.length ? items.length * ROW_HEIGHT : ROW_HEIGHT,
        )}
      />
    );
  }

  const max = items.reduce((m, item) => Math.max(m, item.value), 0);

  return (
    <View accessible accessibilityLabel={accessibilityLabel}>
      {items.map(item => {
        const widthPercent = max > 0 ? (item.value / max) * 100 : 0;
        return (
          <View
            key={item.label}
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              StyleUtils.getHeight(ROW_HEIGHT),
            ]}>
            <Text
              style={[
                styles.textMicroSupporting,
                StyleUtils.getWidthStyle(labelWidth),
              ]}
              numberOfLines={1}>
              {item.label}
            </Text>
            <View style={[styles.flex1, styles.mh1, styles.barListTrack]}>
              <View
                style={[
                  styles.barListFill,
                  StyleUtils.getWidthStyle(`${widthPercent}%`),
                  StyleUtils.getBackgroundColorStyle(fill),
                ]}
              />
            </View>
            <Text
              style={[styles.textMicro, styles.textStrong, styles.barListValue]}
              numberOfLines={1}>
              {formatValue(item.value)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export default BarList;
export type {BarListItem, BarListProps};
