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
 * mark stands.
 *
 * @param formatHour - the label of a whole hour, "21:00"
 */
function getNightLineLabel(
  night: SessionNight,
  formatHour: (ts: Timestamp) => string | undefined,
  translate: LocaleContextProps['translate'],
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

  const parts = [
    translate('sessionNight.span', {from: format(from), to: format(to)}),
  ];
  counts.forEach((count, hour) => {
    if (count <= 0) {
      return;
    }
    parts.push(
      translate('sessionNight.hour', {
        from: format(hours[hour]),
        to: format(hours[hour + 1]),
        drinkCount: roundToTwoDecimalPlaces(count),
      }),
    );
  });
  return parts.join('. ');
}

export default getNightLineLabel;
