import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useRef} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useUserData} from '@components/OnyxProvider';
import {formatDate} from '@libs/DataHandling';
import getSuggestedPeople from '@libs/FriendSuggestions';
import type {SuggestedPerson} from '@libs/FriendSuggestions';
import {isResting} from '@libs/FriendSuggestionsPacing';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import {getDay} from '@libs/ZonedTime';
import * as FriendSuggestions from '@userActions/FriendSuggestions';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useAppFocusEvent from './useAppFocusEvent';
import useNetwork from './useNetwork';
import useOwnDayStartHour from './useOwnDayStartHour';
import useToday from './useToday';

type FriendSuggestionsState = {
  /** Who to show, best guess first. Nobody means that there's no row */
  people: SuggestedPerson[];

  /** How far the row was scrolled when it was last there */
  getOffset: () => number;

  /** The row has moved. That's a use too, unless it was only put back */
  onScrolled: (offset: number) => void;

  /** To be called on every tap, which keeps the row from resting */
  onUse: () => void;
};

/**
 * The people in Home's row of suggestions, and when to ask the server for new
 * ones: once a day, while Home is in front (docs/friend-suggestions.md, 4 and 7).
 *
 * @param userID - the signed-in user
 * @param isAllowed - whether Home has a place for the row now. Without one
 * nothing is read either
 * @param isOnScreen - whether the row is in view, as far as that's known. A day
 * on which it was counts towards its rest
 */
function useFriendSuggestions(
  userID: UserID,
  isAllowed: boolean,
  isOnScreen: boolean,
): FriendSuggestionsState {
  const isFocused = useIsFocused();
  const {isOffline} = useNetwork();
  const userDataList = useUserData();
  const today = formatDate(new Date(useToday()));
  const dayStartHour = useOwnDayStartHour();
  // Kept here and not in the row, which a list unmounts when it scrolls away.
  const offsetRef = useRef(0);
  const [suggestions, suggestionsMeta] = useOnyx(ONYXKEYS.FRIEND_SUGGESTIONS);
  const [pacing, pacingMeta] = useOnyx(ONYXKEYS.FRIEND_SUGGESTIONS_PACING);
  // Not before both are in from the device: Onyx would put the stored people
  // over an answer that beat them, and a row that rests would show for a moment.
  const isLoaded =
    suggestionsMeta.status === 'loaded' && pacingMeta.status === 'loaded';
  const isAvailable = isAllowed && isLoaded && !isResting(pacing, today);

  const canRead =
    isAvailable && isFocused && !isOffline && !suggestions?.is_off;
  const fetchedAt = suggestions?.fetched_at;
  const snoozedUntil = suggestions?.snoozed_until;
  const readIfDue = useCallback(() => {
    if (!canRead || (snoozedUntil && Date.now() < snoozedUntil)) {
      return;
    }
    if (
      fetchedAt &&
      getDay(fetchedAt, getDeviceTimezone(), dayStartHour) === today
    ) {
      return;
    }
    FriendSuggestions.readFriendSuggestions(!!fetchedAt);
  }, [canRead, dayStartHour, fetchedAt, snoozedUntil, today]);
  // The callback changes with everything that can make a read due: Home coming
  // into view, the connection, a new day, suggestions switched on again.
  useEffect(() => {
    readIfDue();
  }, [readIfDue]);
  useAppFocusEvent(readIfDue);

  const people = isAvailable
    ? getSuggestedPeople(suggestions, userID, userDataList)
    : [];

  const isSeen = people.length > 0 && isOnScreen && isFocused;
  useEffect(() => {
    if (!isSeen) {
      return;
    }
    FriendSuggestions.countSuggestionsShown(pacing, today);
  }, [isSeen, pacing, today]);

  const onUse = () => FriendSuggestions.recordSuggestionsUse(pacing, today);

  return {
    people,
    getOffset: () => offsetRef.current,
    onScrolled: (offset: number) => {
      if (Math.abs(offset - offsetRef.current) < 1) {
        return;
      }
      offsetRef.current = offset;
      onUse();
    },
    onUse,
  };
}

export default useFriendSuggestions;
export type {FriendSuggestionsState};
