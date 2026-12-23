import React from 'react';
import {View} from 'react-native';
import Svg, {G, Line, Path, Rect} from 'react-native-svg';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import AxisLabels from './AxisLabels';
import ChartTouchArea from './ChartTouchArea';
import type {SelectBar} from './ChartTouchArea';
import GridLabels, {getGridGutter} from './GridLabels';
import type {AxisLabel, ChartBar, LabelAnchor} from './geometry';
import {
  getBarPaths,
  getBarSlot,
  getBarTotal,
  getFittingLabels,
  getTicks,
} from './geometry';
import type {ChartTone} from './tones';
import {AXIS_HEIGHT, AXIS_FONT_SIZE, PLOT_TOP_PADDING} from './metrics';

/** How much of the bars that aren't selected stays visible. */
const FADED_OPACITY = 0.32;
const OUTLINE_WIDTH = 1;
/** A bar that isn't whole keeps its outline and loses most of its fill. */
const PARTIAL_FILL_OPACITY = 0.35;
/** The column behind the selected bar, so that an empty one shows as well. */
const COLUMN_OPACITY = 0.3;
const COLUMN_RADIUS = 4;

type BarChartProps = {
  bars: readonly ChartBar[];
  tones: readonly ChartTone[];

  /** The tone of the small mark a counted bar with nothing in it gets. */
  zeroTone?: number;

  /** Width of the whole chart, grid labels included. */
  width: number;

  /** Height of the plot, without the labels under it. */
  height: number;

  labels: readonly AxisLabel[];
  labelAnchor?: LabelAnchor;

  /** Draws the average as a line across the bars. */
  average?: number;

  /** Numbers of the grid lines, already in the person's language. */
  formatTick: (value: number) => string;

  selectedIndex: number | null;
  onSelect: SelectBar;
  accessibilityLabel: string;
  valueText: string | undefined;
  testID: string;
};

type BarShapesProps = {
  bars: readonly ChartBar[];
  tones: readonly ChartTone[];
  zeroTone: number | undefined;
  plotWidth: number;
  height: number;
  max: number;

  /** Only this bar, or all of them. */
  onlyIndex?: number;
};

/** The bars: one path for each colour, however many bars there are. */
function BarShapes({
  bars,
  tones,
  zeroTone,
  plotWidth,
  height,
  max,
  onlyIndex,
}: BarShapesProps) {
  const paths = getBarPaths(
    bars,
    {width: plotWidth, height, max},
    onlyIndex === undefined ? bars.map((_, index) => index) : [onlyIndex],
    {zeroTone, inset: OUTLINE_WIDTH / 2},
  );

  return paths.map(({tone, d, isMark, isPartial}) => {
    const {fill, edge} = tones[tone] ?? tones[0];
    return (
      <Path
        key={`${tone}-${isMark}-${isPartial}`}
        d={d}
        // A mark is too low to have both a fill and an outline.
        fill={isMark ? edge : fill}
        fillOpacity={isPartial ? PARTIAL_FILL_OPACITY : 1}
        stroke={isMark ? undefined : edge}
        strokeWidth={OUTLINE_WIDTH}
        strokeLinejoin="round"
      />
    );
  });
}

BarShapes.displayName = 'BarShapes';

/**
 * Bars on one baseline with a few grid lines behind them. It holds no state:
 * the card keeps the selection, because its headline shows the selected bar.
 */
function BarChart({
  bars,
  tones,
  zeroTone,
  width,
  height,
  labels,
  labelAnchor = 'center',
  average,
  formatTick,
  selectedIndex,
  onSelect,
  accessibilityLabel,
  valueText,
  testID,
}: BarChartProps) {
  const theme = useTheme();
  const StyleUtils = useStyleUtils();

  const max = Math.max(average ?? 0, ...bars.map(getBarTotal));
  const ticks = getTicks(max).map(value => ({value, text: formatTick(value)}));
  const gutter = getGridGutter(ticks.map(({text}) => text));
  const plotWidth = Math.max(0, width - gutter);
  const getY = (value: number) => height - (value / max) * height;
  const slot =
    selectedIndex === null
      ? undefined
      : getBarSlot(selectedIndex, bars.length, plotWidth);
  const columnWidth = plotWidth / Math.max(1, bars.length);

  const firstIndex = bars.findIndex(bar => bar.state === 'counted');
  const lastIndex = bars.findLastIndex(bar => bar.state === 'counted');

  return (
    <ChartTouchArea
      count={bars.length}
      firstIndex={Math.max(0, firstIndex)}
      lastIndex={lastIndex}
      plotWidth={plotWidth}
      selectedIndex={selectedIndex}
      onSelect={onSelect}
      accessibilityLabel={accessibilityLabel}
      valueText={valueText}
      testID={testID}>
      <View
        pointerEvents="none"
        style={StyleUtils.getWidthAndHeightStyle(
          width,
          PLOT_TOP_PADDING + height + AXIS_HEIGHT,
        )}>
        <Svg width={plotWidth} height={PLOT_TOP_PADDING + height + 1}>
          <G y={PLOT_TOP_PADDING}>
            {ticks.map(({value}) => (
              <Line
                key={value}
                x1={0}
                x2={plotWidth}
                y1={getY(value)}
                y2={getY(value)}
                stroke={theme.border}
                strokeWidth={0.5}
              />
            ))}
            {!!slot && (
              <Rect
                x={slot.center - columnWidth / 2}
                y={-PLOT_TOP_PADDING}
                width={columnWidth}
                height={height + PLOT_TOP_PADDING}
                rx={Math.min(COLUMN_RADIUS, columnWidth / 2)}
                fill={theme.border}
                opacity={COLUMN_OPACITY}
              />
            )}
            <G opacity={selectedIndex === null ? 1 : FADED_OPACITY}>
              <BarShapes
                bars={bars}
                tones={tones}
                zeroTone={zeroTone}
                plotWidth={plotWidth}
                height={height}
                max={max}
              />
            </G>
            {selectedIndex !== null && (
              <BarShapes
                bars={bars}
                tones={tones}
                zeroTone={zeroTone}
                plotWidth={plotWidth}
                height={height}
                max={max}
                onlyIndex={selectedIndex}
              />
            )}
            <Line
              x1={0}
              x2={plotWidth}
              y1={height + 0.5}
              y2={height + 0.5}
              stroke={theme.border}
              strokeWidth={1}
            />
            {!!average && (
              <Line
                x1={0}
                x2={plotWidth}
                y1={getY(average)}
                y2={getY(average)}
                stroke={theme.textSupporting}
                strokeWidth={1.5}
                strokeDasharray={[6, 4]}
              />
            )}
          </G>
        </Svg>
        <GridLabels ticks={ticks} width={width} gutter={gutter} getY={getY} />
        <AxisLabels
          labels={getFittingLabels(
            labels,
            bars.length,
            plotWidth,
            AXIS_FONT_SIZE,
            labelAnchor,
          )}
          count={bars.length}
          plotWidth={plotWidth}
          top={PLOT_TOP_PADDING + height}
          anchor={labelAnchor}
          selectedIndex={selectedIndex}
        />
      </View>
    </ChartTouchArea>
  );
}

BarChart.displayName = 'BarChart';

export default BarChart;
export type {BarChartProps};
