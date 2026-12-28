import {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import type {PlusState} from '@libs/Plus/entitlement';
import {wasWithoutPlus} from '@libs/Plus/nudges';
import type {PlusSurface} from '@libs/Plus/plan';
import getPlusNow from '@libs/Plus/time';
import * as PlusActions from '@userActions/Plus';
import * as Subscriptions from '@userActions/Subscriptions';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusNudges, PlusStoreState} from '@src/types/onyx';
import usePlusLab from './usePlusLab';

type KnownPlusInput = {
  /** Nothing is written down while the plan is off */
  isPlanOn: boolean;

  /** What `usePlus` says */
  state: PlusState;

  history: OnyxEntry<PlusNudges>;
};

/** For the keys of which it only matters that they have been read. */
const nothingSelector = () => undefined;

/**
 * Whether they have Plus, as the ads take it: `undefined` until the app knows.
 *
 * As the app opens, neither the server nor the store has answered yet. For the
 * card on Home their last "no" is an answer until they have, so that it can be
 * there in the first frame. What this phone has stored has to be read by then,
 * or a "yes" in it would come a moment after the card.
 */
function useKnownPlus(
  surface: PlusSurface,
  {isPlanOn, state, history}: KnownPlusInput,
): boolean | undefined {
  const {auth} = useFirebase();
  const accountID = auth?.currentUser?.uid;
  const lab = usePlusLab();
  const dayOffset = lab?.dayOffset;
  const isPretended = !!lab?.identity;
  const [openedAt] = useState(() => getPlusNow(dayOffset));

  const [, configMetadata] = useOnyx(ONYXKEYS.CONFIG, {
    selector: nothingSelector,
    canBeMissing: true,
  });
  const [, recordMetadata] = useOnyx(ONYXKEYS.USER_PRIVATE_DATA, {
    selector: nothingSelector,
    canBeMissing: true,
  });
  const [storeState, storeMetadata] = useOnyx(ONYXKEYS.PLUS_STORE_STATE, {
    canBeMissing: true,
  });
  const isRead = [configMetadata, recordMetadata, storeMetadata].every(
    ({status}) => status === 'loaded',
  );

  const {isKnown, hasPlus} = state;
  const hasStoreAnswered = isAnswerFor(storeState, accountID);
  useEffect(() => {
    if (
      surface !== 'HOME_CARD' ||
      !isPlanOn ||
      !isKnown ||
      isPretended ||
      !accountID ||
      (!hasPlus && !hasStoreAnswered && Subscriptions.isStoreAsked())
    ) {
      return;
    }
    PlusActions.rememberAnswer(hasPlus, accountID, getPlusNow(dayOffset));
  }, [
    surface,
    isPlanOn,
    isKnown,
    isPretended,
    accountID,
    hasPlus,
    hasStoreAnswered,
    dayOffset,
  ]);

  if (isKnown) {
    return hasPlus;
  }
  return surface === 'HOME_CARD' &&
    isRead &&
    wasWithoutPlus(history, accountID, openedAt)
    ? false
    : undefined;
}

/** Whether the store has said anything about this account. */
function isAnswerFor(
  storeState: OnyxEntry<PlusStoreState>,
  accountID: string | undefined,
): boolean {
  return !!accountID && storeState?.accountID === accountID;
}

export default useKnownPlus;
