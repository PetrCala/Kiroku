import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import formatSessionDuration from '@libs/formatSessionDuration';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {FeedItemDescription} from './describeFeedItem';

type FeedCardLabelParams = FeedItemDescription & {
  isPrivate: boolean;
  caption: string | undefined;
  numbers: SessionNumbers;
};

/**
 * What a screen reader says for a whole card. It's the only place a blackout is
 * put in words, because the scale that shows it is hidden from screen readers.
 */
function getFeedCardLabel(
  {
    ownerName,
    sessionName,
    day,
    isPrivate,
    caption,
    numbers,
  }: FeedCardLabelParams,
  translate: LocaleContextProps['translate'],
): string {
  const {units, durationMs, isLive, isBlackout, drinkCounts} = numbers;

  let duration: string | undefined;
  if (durationMs !== undefined) {
    duration = formatSessionDuration(durationMs);
    if (isLive) {
      duration = translate('sessionNumbers.soFar', {duration});
    }
  }

  return [
    ownerName,
    sessionName,
    day,
    isLive && translate('homeScreen.feed.live'),
    isPrivate && translate('homeScreen.feed.onlyYou'),
    `${units} ${translate('sessionNumbers.units', {unitCount: units})}`,
    duration,
    isBlackout && translate('liveSessionScreen.blackout'),
    ...drinkCounts.map(
      ({key, count}) =>
        `${translate(findDrinkNameTranslationKey(key))} ${translate(
          'liveSessionScreen.entryMultiplier',
          {count},
        )}`,
    ),
    caption,
  ]
    .filter(Boolean)
    .join(', ');
}

export default getFeedCardLabel;
