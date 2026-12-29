import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import type {SessionNight} from '@libs/SessionReplay/night';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import {getNightLineHours} from './nightLineLayout';

const HOUR = 60 * 60 * 1000;

/**
 * What a screen reader hears for the line of a timed night: the whole hours it
 * runs between, then how many drinks there were between each two whole hours,
 * for the hours that had any. "From 20:00 to 02:00. 20:00 to 21:00: 2 drinks.
 * 23:00 to 00:00: 3 drinks". Like the picture, it says no time for a single
 * drink, and a group of drinks counts in the hour of its first one, where its
 * mark stands. The night the clocks go back has one hour twice, and where the
 * line runs past it both are said as one: "02:00 to 03:00". A line that is
 * only that hour still says "02:00 to 02:00", which is rare enough to leave
 * (docs/session-replay.md, 7).
 *
 * Photos on the line come last, as how many there are: "2 photos". Like a
 * drink, none has its time told.
 *
 * @param formatHour - the label of a whole hour, "21:00"
 * @param photoCount - how many photos stand on the line
 */
function getNightLineLabel(
  night: SessionNight,
  formatHour: (ts: Timestamp) => string | undefined,
  translate: LocaleContextProps['translate'],
  photoCount = 0,
): string {
  const {from, to, hours} = getNightLineHours(night);
  const counts = hours.slice(1).map(() => 0);
  night.groups.forEach(({ts, drinkCount}) => {
    const hour = Math.max(
      0,
      Math.min(counts.length - 1, Math.floor((ts - from) / HOUR)),
    );
    counts[hour] += drinkCount;
  });
  const format = (ts: Timestamp) => formatHour(ts) ?? '';

  // Each whole hour to the next. An hour told twice ends where it begins,
  // so it goes into the hour after it, or the one before at the night's end.
  const spans: Array<{from: Timestamp; to: Timestamp; count: number}> = [];
  let carried: {from: Timestamp; count: number} | undefined;
  counts.forEach((count, hour) => {
    const span = {
      from: carried?.from ?? hours[hour],
      to: hours[hour + 1],
      count: count + (carried?.count ?? 0),
    };
    carried = undefined;
    if (format(span.from) !== format(span.to)) {
      spans.push(span);
      return;
    }
    const previous = spans.at(-1);
    if (hour < counts.length - 1) {
      carried = span;
    } else if (previous) {
      previous.to = span.to;
      previous.count += span.count;
    } else {
      spans.push(span);
    }
  });

  const parts = [
    translate('sessionNight.span', {from: format(from), to: format(to)}),
  ];
  spans.forEach(span => {
    if (span.count <= 0) {
      return;
    }
    parts.push(
      translate('sessionNight.hour', {
        from: format(span.from),
        to: format(span.to),
        drinkCount: roundToTwoDecimalPlaces(span.count),
      }),
    );
  });
  if (photoCount > 0) {
    parts.push(translate('sessionNight.photos', {photoCount}));
  }
  return parts.join('. ');
}

export default getNightLineLabel;
