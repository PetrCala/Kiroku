import React from 'react';
import {View} from 'react-native';
import Svg, {Circle, G, Line, Path} from 'react-native-svg';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import AxisLabels from './AxisLabels';
import ChartTouchArea from './ChartTouchArea';
import type {SelectBar} from './ChartTouchArea';
import {
  estimateTextWidth,
  getFittingLabels,
  getLinePath,
  getStepX,
} from './geometry';
import type {AxisLabel, LabelAnchor} from './geometry';
import {
  AXIS_FONT_SIZE,
  AXIS_HEIGHT,
  AXIS_LINE_HEIGHT,
  COMPARISON_DASH,
  COMPARISON_LINE_WIDTH,
  LINE_WIDTH,
} from './metrics';

const DOT_RADIUS = 4;
/** A ring in the card's colour, so a dot stands out where the lines cross. */
const DOT_RING = 2;
const END_LABEL_GAP = 7;
const PLOT_PADDING = DOT_RADIUS + DOT_RING;

type LineChartProps = {
  /** This period, one value a day, up to today. */
  current: readonly number[];

  /** The period before, to its end. */
  before: readonly number[];

  width: number;
  height: number;
  labels: readonly AxisLabel[];
  labelAnchor: LabelAnchor;
  formatValue: (value: number) => string;

  /** How many days one step of the keyboard or the screen reader takes. */
  stepSize: number;

  selectedIndex: number | null;
  onSelect: SelectBar;
  accessibilityLabel: string;
  valueText: string | undefined;
  testID: string;
};

type EndLabel = {key: string; text: string; top: number; left: number};

/** The two numbers at the ends of the lines, kept a line apart. */
function getEndLabels(
  current: {x: number; y: number; text: string},
  before: {x: number; y: number; text: string; yAtCurrentEnd: number},
  bounds: {plotWidth: number; height: number},
): EndLabel[] {
  const half = AXIS_LINE_HEIGHT / 2;
  const clamp = (top: number) =>
    Math.max(-half, Math.min(bounds.height - half, top));
  let beforeTop = clamp(before.y - half);
  const isSideBySide =
    before.x - current.x <
    estimateTextWidth(current.text, AXIS_FONT_SIZE) + END_LABEL_GAP * 2;

  if (!isSideBySide) {
    // This period's line has stopped and the other one goes on rising past it,
    // so the free side is the one away from it.
    const isBelow = current.y > before.yAtCurrentEnd;
    return [
      {
        key: 'current',
        text: current.text,
        top: clamp(current.y - half + (isBelow ? half : -half)),
        left: current.x + END_LABEL_GAP,
      },
      {
        key: 'before',
        text: before.text,
        top: beforeTop,
        left: bounds.plotWidth + END_LABEL_GAP,
      },
    ];
  }

  let currentTop = clamp(current.y - half);
  const overlap = AXIS_LINE_HEIGHT - Math.abs(currentTop - beforeTop);
  if (overlap > 0) {
    const push = (currentTop <= beforeTop ? -1 : 1) * (overlap / 2);
    currentTop += push;
    beforeTop -= push;
  }
  const left = Math.max(current.x, bounds.plotWidth) + END_LABEL_GAP;
  return [
    {key: 'current', text: current.text, top: currentTop, left},
    {key: 'before', text: before.text, top: beforeTop, left},
  ];
}

/**
 * Two running totals from the first day on: this period solid, the one before
 * dashed and paler. The lines carry their own end values, so there's no grid to
 * read them off.
 */
function LineChart({
  current,
  before,
  width,
  height,
  labels,
  labelAnchor,
  formatValue,
  stepSize,
  selectedIndex,
  onSelect,
  accessibilityLabel,
  valueText,
  testID,
}: LineChartProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();

  const stepCount = Math.max(current.length, before.length, 1);
  const currentEnd = current.at(-1) ?? 0;
  const beforeEnd = before.at(-1) ?? 0;
  const currentText = formatValue(currentEnd);
  const beforeText = formatValue(beforeEnd);
  const gutter =
    Math.ceil(
      Math.max(
        estimateTextWidth(currentText, AXIS_FONT_SIZE),
        estimateTextWidth(beforeText, AXIS_FONT_SIZE),
      ),
    ) + END_LABEL_GAP;
  const plotWidth = Math.max(0, width - gutter);
  const max = Math.max(currentEnd, beforeEnd);
  const frame = {width: plotWidth, height, max};
  const getY = (value: number) =>
    max > 0 ? height - (value / max) * height : height;

  const lastIndex = current.length - 1;
  const currentX = getStepX(lastIndex, stepCount, plotWidth);
  const beforeX = getStepX(before.length - 1, stepCount, plotWidth);
  const endLabels = getEndLabels(
    {x: currentX, y: getY(currentEnd), text: currentText},
    {
      x: beforeX,
      y: getY(beforeEnd),
      text: beforeText,
      yAtCurrentEnd: getY(before[lastIndex] ?? beforeEnd),
    },
    {plotWidth, height},
  );
  const selectedX =
    selectedIndex === null
      ? undefined
      : getStepX(selectedIndex, stepCount, plotWidth);
  const dotIndex = selectedIndex ?? lastIndex;

  const renderDot = (x: number, value: number, color: string) => (
    <Circle
      cx={x}
      cy={getY(value)}
      r={DOT_RADIUS + DOT_RING / 2}
      fill={color}
      stroke={theme.cardBG}
      strokeWidth={DOT_RING}
    />
  );

  return (
    <ChartTouchArea
      count={stepCount}
      firstIndex={0}
      lastIndex={lastIndex}
      plotWidth={plotWidth}
      stepSize={stepSize}
      selectedIndex={selectedIndex}
      onSelect={onSelect}
      accessibilityLabel={accessibilityLabel}
      valueText={valueText}
      testID={testID}>
      <View
        pointerEvents="none"
        style={StyleUtils.getWidthAndHeightStyle(
          width,
          PLOT_PADDING + height + AXIS_HEIGHT,
        )}>
        <Svg width={width} height={PLOT_PADDING * 2 + height}>
          <G y={PLOT_PADDING}>
            <Line
              x1={0}
              x2={plotWidth}
              y1={height + 0.5}
              y2={height + 0.5}
              stroke={theme.border}
              strokeWidth={1}
            />
            {selectedX !== undefined && (
              <Line
                x1={selectedX}
                x2={selectedX}
                y1={-PLOT_PADDING}
                y2={height}
                stroke={theme.icon}
                strokeWidth={1}
              />
            )}
            <Path
              d={getLinePath(before, frame, stepCount)}
              fill="none"
              stroke={theme.chartComparison}
              strokeWidth={COMPARISON_LINE_WIDTH}
              strokeDasharray={COMPARISON_DASH}
              strokeLinejoin="round"
            />
            <Path
              d={getLinePath(current, frame, stepCount)}
              fill="none"
              stroke={theme.chartInk}
              strokeWidth={LINE_WIDTH}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {selectedIndex !== null &&
              renderDot(
                getStepX(selectedIndex, stepCount, plotWidth),
                before[selectedIndex] ?? beforeEnd,
                theme.chartComparison,
              )}
            {renderDot(
              getStepX(dotIndex, stepCount, plotWidth),
              current[dotIndex] ?? currentEnd,
              theme.chartInk,
            )}
          </G>
        </Svg>
        {selectedIndex === null &&
          endLabels.map(({key, text, top, left}) => (
            <Text
              key={key}
              numberOfLines={1}
              style={[
                styles.statsAxisText,
                styles.statsAxisLabel(left, PLOT_PADDING + top),
                key === 'current' && styles.statsAxisTextStrong,
              ]}>
              {text}
            </Text>
          ))}
        <AxisLabels
          labels={getFittingLabels(
            labels,
            stepCount,
            plotWidth,
            AXIS_FONT_SIZE,
            labelAnchor,
          )}
          count={stepCount}
          plotWidth={plotWidth}
          top={PLOT_PADDING + height}
          anchor={labelAnchor}
          selectedIndex={null}
        />
      </View>
    </ChartTouchArea>
  );
}

LineChart.displayName = 'LineChart';

export default LineChart;
export {getEndLabels};
export type {LineChartProps};
