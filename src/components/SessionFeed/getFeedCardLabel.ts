import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import formatKnownDuration from '@libs/formatKnownDuration';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {FeedItemDescription} from './describeFeedItem';

type FeedCardLabelParams = Pick<FeedItemDescription, 'ownerName'> &
  Partial<Pick<FeedItemDescription, 'sessionName' | 'day'>> & {
    isPrivate: boolean;

    /** Where they stand, when it isn't just "Live" or nothing */
    state?: string;
    caption?: string;
    numbers: SessionNumbers;
  };

/**
 * What a screen reader says for a whole card, or for somebody's row on a joint
 * one, which has no name, day or caption of its own. It's the only place a
 * blackout is put in words, because the scale that shows it is hidden from
 * screen readers.
 */
function getFeedCardLabel(
  {
    ownerName,
    sessionName,
    day,
    isPrivate,
    state,
    caption,
    numbers,
  }: FeedCardLabelParams,
  translate: LocaleContextProps['translate'],
): string {
  const {units, isLive, isBlackout, drinkCounts} = numbers;

  return [
    ownerName,
    sessionName,
    day,
    state ?? (isLive && translate('homeScreen.feed.live')),
    isPrivate && translate('homeScreen.feed.onlyYou'),
    `${units} ${translate('sessionNumbers.units', {unitCount: units})}`,
    formatKnownDuration(numbers, translate),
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
