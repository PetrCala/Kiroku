/** A laid out line, as `TextLines` reports it. */
type CaptionLine = {text: string; width: number};

/**
 * Room left over at the cut, in characters. How many fit is worked out from how
 * wide they are on average, and the ones that stay may be wider than that.
 */
const SPARE_CHARACTERS = 2;

/**
 * How much of a caption fits in front of its "more" link, which has to end up
 * on the last line the caption is allowed. Cut between words.
 *
 * @param lines - the whole caption's lines
 * @param maxLines - how many of them may show
 * @param width - the width they're set in
 * @param linkWidth - how much of that the link needs
 * @returns the shortened caption, or `undefined` when all of it fits
 */
function fitCaption(
  lines: CaptionLine[],
  maxLines: number,
  width: number,
  linkWidth: number,
): string | undefined {
  if (lines.length <= maxLines) {
    return undefined;
  }

  const whole = lines
    .slice(0, maxLines - 1)
    .map(line => line.text)
    .join('');
  const last = lines[maxLines - 1];
  let end = last.text.trimEnd();
  const room = width - linkWidth;
  if (last.width > room) {
    const averageWidth = last.width / last.text.length;
    const fitting = Math.floor(room / averageWidth) - SPARE_CHARACTERS;
    const cut = end.slice(0, Math.max(0, fitting));
    const lastSpace = cut.lastIndexOf(' ');
    end = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  }
  return `${whole}${end}`.trimEnd();
}

export default fitCaption;
