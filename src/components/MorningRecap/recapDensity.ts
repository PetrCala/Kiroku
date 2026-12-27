import variables from '@styles/variables';
import type {RecapSize} from './types';

/** How tightly the recap is laid out, from the room it has. */
type RecapDensity = {
  /** Low: the parts stand closer together and the chips give up height */
  isShort: boolean;

  /** Slim: smaller type and margins */
  isNarrow: boolean;

  /** The width left between the side margins */
  contentWidth: number;
};

/** An average character of the bold type, as a part of its size. Rather wide. */
const CHARACTER_WIDTH_RATIO = 0.58;

function getRecapDensity({width, height}: RecapSize): RecapDensity {
  const isNarrow = width <= variables.recapSmallWidthBreakpoint;
  const margin = isNarrow
    ? variables.recapBodyMarginSmall
    : variables.recapBodyMargin;
  return {
    isShort: height <= variables.recapShortHeightBreakpoint,
    isNarrow,
    contentWidth: width - 2 * margin,
  };
}

function getLineCount(text: string, fontSize: number, width: number): number {
  return Math.max(
    1,
    Math.ceil((text.length * fontSize * CHARACTER_WIDTH_RATIO) / width),
  );
}

/**
 * The least height a question fits in, with its chips at their lowest. Under it
 * the question scrolls. Estimated, so that nothing has to be drawn first and
 * then moved: a line too many only makes it scroll a little early.
 */
function getQuestionMinHeight(
  title: string,
  hints: string[],
  hasOther: boolean,
  {isShort, isNarrow, contentWidth}: RecapDensity,
): number {
  const titleLines = getLineCount(
    title,
    isNarrow ? variables.fontSizeh2 : variables.fontSizeXLarge,
    contentWidth,
  );
  const hintLines = Math.max(
    ...hints.map(hint =>
      getLineCount(hint, variables.fontSizeLabel, contentWidth),
    ),
  );
  // The paddings and margins of `recapQuestion*` and `recapTokens`.
  const space = isShort ? 6 + 4 + 4 + 10 + 6 : 10 + 12 + 4 + 14 + 8;
  return (
    space +
    titleLines *
      (isNarrow
        ? variables.recapHeadingLineHeight
        : variables.recapQuestionLineHeight) +
    hintLines * variables.lineHeightLarge +
    (isShort
      ? variables.recapGridMinHeightShort
      : variables.recapGridMinHeight) +
    (hasOther ? variables.recapGridGap + variables.recapRowHeight : 0) +
    variables.recapRowHeight
  );
}

/**
 * How wide each token is. They share the row. When that would leave them too
 * narrow, the row scrolls and the last one in view is cut in half, which is
 * what says there are more.
 */
function getTokenWidth(count: number, rowWidth: number): number {
  const {recapTokenGap, recapTokenMaxWidth, recapTokenMinWidth} = variables;
  if (count <= 0) {
    return 0;
  }
  let width = Math.min(
    recapTokenMaxWidth,
    (rowWidth - recapTokenGap * (count - 1)) / count,
  );
  for (
    let inView = count - 0.5;
    width < recapTokenMinWidth && inView > 1;
    inView -= 1
  ) {
    width = (rowWidth - recapTokenGap * Math.floor(inView)) / inView;
  }
  return Math.floor(width * 10) / 10;
}

export {getQuestionMinHeight, getRecapDensity, getTokenWidth};
export type {RecapDensity};
