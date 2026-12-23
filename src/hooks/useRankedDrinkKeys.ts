import {useCallback, useEffect, useRef, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import isEqual from 'lodash/isEqual';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import {getPickSignature} from '@libs/UsualDrinks';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import useAppFocusEvent from './useAppFocusEvent';
import useDrinkProfile from './useDrinkProfile';
import useUsualDrinks from './useUsualDrinks';

/**
 * Every drink type in the user's own order (`rankDrinkKeys`), as the session
 * screen's wheel lists them, held still while the screen is in front of the
 * user.
 *
 * The order comes from finished sessions, so logging a drink never moves it.
 * The profile behind it can still change under a mounted screen (history
 * arriving after a cold start, a past session edited on another device), and a
 * row that moves while a thumb is on its way to it picks the wrong drink.
 * So the list is ranked once and re-ranked only at moments the user is not
 * looking at it: when the screen comes back into focus, when the app returns
 * to the foreground, when a different session is shown, and when their pick of
 * usual drinks changes, which happens on another screen. The Home live card
 * treats its quick-add row the same way.
 */
function useRankedDrinkKeys(session: DrinkingSession | undefined): DrinkKey[] {
  const drinkProfile = useDrinkProfile();
  const pickSignature = getPickSignature(useUsualDrinks());

  // The re-rank triggers read the latest inputs through a ref, so they don't
  // re-run on every tap (each tap changes `session`).
  const rankInputs = useRef({drinkProfile, session});
  useEffect(() => {
    rankInputs.current = {drinkProfile, session};
  });
  const [rankedDrinkKeys, setRankedDrinkKeys] = useState<DrinkKey[]>(() =>
    rankDrinkKeys(drinkProfile, session),
  );
  const reRank = useCallback(() => {
    const inputs = rankInputs.current;
    const next = rankDrinkKeys(inputs.drinkProfile, inputs.session);
    setRankedDrinkKeys(current => (isEqual(current, next) ? current : next));
  }, []);
  useFocusEffect(reRank);
  useAppFocusEvent(reRank);

  const sessionID = session?.id;
  // A screen opened before the user's history has loaded ranks by the
  // population prior. That is not their order, so rank again once there is
  // history to rank by.
  const hasHistory = drinkProfile.session_count > 0;
  useEffect(() => {
    reRank();
  }, [sessionID, hasHistory, pickSignature, reRank]);

  return rankedDrinkKeys;
}

export default useRankedDrinkKeys;
