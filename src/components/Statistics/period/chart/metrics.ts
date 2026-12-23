import variables from '@styles/variables';

/** Labels around a plot. The size follows the system's text size. */
const AXIS_FONT_SIZE = variables.fontSizeSmall;
const AXIS_LINE_HEIGHT = variables.statsAxisLineHeight;
/** Room under the plot for the labels of the bars. */
const AXIS_HEIGHT = AXIS_LINE_HEIGHT + 5;
/** Room above the plot, so the label of the top grid line isn't cut. */
const PLOT_TOP_PADDING = Math.ceil(AXIS_LINE_HEIGHT / 2);

/** The line of this period, and the dashes of the one it's compared with. */
const LINE_WIDTH = 2.5;
const COMPARISON_LINE_WIDTH = 2;
const COMPARISON_DASH = [5, 3];

export {
  AXIS_FONT_SIZE,
  AXIS_HEIGHT,
  AXIS_LINE_HEIGHT,
  COMPARISON_DASH,
  COMPARISON_LINE_WIDTH,
  LINE_WIDTH,
  PLOT_TOP_PADDING,
};
