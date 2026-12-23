import {useMemo} from 'react';
import useTheme from '@hooks/useTheme';
import type {ChartTheme} from './types';

/**
 * Compose chart colors from the active app theme. The intensity ramp goes
 * from the chart background (theme.borderLighter) through translucent
 * yellow (theme.warning) up to orange (theme.add) for the heaviest bucket
 * — matches the "yellow → orange, never red" tone constraint in the
 * design doc §3.
 *
 * Note: `Preferences.units_to_colors` carries SDU *thresholds* (not
 * colors), so it does not feed the theme directly. Heatmap selectors
 * already own the bucketing thresholds — see selectCalendarHeatmap.
 */
function useChartTheme(): ChartTheme {
  const {
    textSupporting,
    border,
    borderLighter,
    appColor,
    chartTrendLine,
    warning,
    add,
  } = useTheme();
  return useMemo<ChartTheme>(
    () => ({
      axisLabel: textSupporting,
      axisLine: border,
      gridLine: borderLighter,
      primaryFill: appColor,
      primaryStroke: appColor,
      // ~20% alpha suffix on the theme accent for the band-of-normal stripe.
      bandFill: `${appColor}33`,
      // Faint accent fill (~33% alpha) for "raw weekly units" bars — context
      // the prominent trend line reads above.
      barFill: `${appColor}55`,
      // A deeper amber for the weekly trend line so it pops above the faint
      // bars. Brand-family (yellow→amber), never red — per design doc §3.
      trendStroke: chartTrendLine,
      // Muted ~67% alpha on the supporting text color for dashed
      // "vs previous period" overlays — visible but never competes with
      // the primary series.
      comparisonStroke: `${textSupporting}AA`,
      intensityRamp: [
        borderLighter,
        `${warning}55`,
        `${warning}AA`,
        warning,
        add,
      ],
    }),
    [
      textSupporting,
      border,
      borderLighter,
      appColor,
      chartTrendLine,
      warning,
      add,
    ],
  );
}

export default useChartTheme;
