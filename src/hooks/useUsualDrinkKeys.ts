import {useCallback, useEffect, useRef, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import isEqual from 'lodash/isEqual';
import {getUsualDrinkKeys} from '@libs/SessionCapture';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import useAppFocusEvent from './useAppFocusEvent';
import useDrinkProfile from './useDrinkProfile';

/**
 * The usual drink types the session screen's capture bar offers
 * (`getUsualDrinkKeys`), held still while the screen is in front of the user.
 *
 * The order comes from finished sessions, so logging a drink never moves it.
 * The profile behind it can still change under a mounted screen (history
 * arriving after a cold start, a past session edited on another device), and a
 * button that changes while a thumb is on its way to it logs the wrong drink.
 * So the row is ranked once and re-ranked only at moments the user is not
 * looking at it: when the screen comes back into focus, when the app returns
 * to the foreground, and when a different session is shown. The Home live
 * card treats its quick-add row the same way.
 */
function useUsualDrinkKeys(session: DrinkingSession | undefined): DrinkKey[] {
  const drinkProfile = useDrinkProfile();

  // The re-rank triggers read the latest inputs through a ref, so they don't
  // re-run on every tap (each tap changes `session`).
  const rankInputs = useRef({drinkProfile, session});
  useEffect(() => {
    rankInputs.current = {drinkProfile, session};
  });
  const [usualDrinkKeys, setUsualDrinkKeys] = useState<DrinkKey[]>(() =>
    getUsualDrinkKeys(drinkProfile, session),
  );
  const reRank = useCallback(() => {
    const inputs = rankInputs.current;
    const next = getUsualDrinkKeys(inputs.drinkProfile, inputs.session);
    setUsualDrinkKeys(current => (isEqual(current, next) ? current : next));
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
  }, [sessionID, hasHistory, reRank]);

  return usualDrinkKeys;
}

export default useUsualDrinkKeys;
