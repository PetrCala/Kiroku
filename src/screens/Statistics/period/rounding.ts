/** From here up a figure is a whole number: a decimal would say nothing. */
const WHOLE_FROM = 10_000;

/** What is shown of a figure: one decimal, or none in the tens of thousands. */
function roundFigure(value: number): number {
  const tenths = Math.round(value * 10) / 10;
  return Math.abs(tenths) >= WHOLE_FROM ? Math.round(value) : tenths;
}

/**
 * The parts of a total as they're shown under it: rounded so that they add up
 * to the total as that is shown, and so that a part with something in it never
 * reads as 0. The ones that were cut the most get what's left over (largest
 * remainder).
 */
function roundParts(parts: readonly number[], total: number): number[] {
  const shownTotal = roundFigure(total);
  const perUnit = Math.abs(shownTotal) >= WHOLE_FROM ? 1 : 10;
  // Without the noise of the sum: 2.3 in tenths is 22.999999999999996.
  const exact = parts.map(part => Math.round(part * perUnit * 1e6) / 1e6);
  const least = exact.map(steps => (steps > 0 ? 1 : 0));
  const shown = exact.map((steps, index) =>
    Math.max(least[index], Math.floor(steps)),
  );
  const missing =
    Math.round(shownTotal * perUnit) -
    shown.reduce((sum, steps) => sum + steps, 0);

  if (missing > 0) {
    exact
      .map((steps, index) => ({index, cut: steps - shown[index]}))
      .sort((a, b) => b.cut - a.cut)
      .slice(0, missing)
      .forEach(({index}) => {
        shown[index] += 1;
      });
  }
  // Small parts were raised to be seen. The largest one makes up for them.
  if (missing < 0) {
    const largest = shown.indexOf(Math.max(...shown));
    shown[largest] = Math.max(least[largest], shown[largest] + missing);
  }
  return shown.map(steps => steps / perUnit);
}

export {roundFigure, roundParts};
