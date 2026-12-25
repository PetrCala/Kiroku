import {useEffect, useState} from 'react';
import useNetwork from '@hooks/useNetwork';
import usePlusLab from '@hooks/usePlusLab';
import {isSoldHere as getIsSoldHere} from '@libs/Plus/ownStore';
import type {
  PlusOffering,
  PlusPurchaseResult,
  PlusRestoreResult,
} from '@libs/Plus/store';
import {
  fetchPlusOffering,
  purchasePlus,
  restorePlus,
} from '@userActions/Subscriptions';
import {isMonthly} from './plusTexts';

/** What the page tells about the last try, and whether it's bad news. */
type PlusNotice = {
  text:
    | 'plus.page.alreadyOwned'
    | 'plus.page.otherAccount'
    | 'plus.page.pending'
    | 'plus.page.purchaseError'
    | 'plus.page.restoreEmpty'
    | 'plus.page.restored'
    | 'plus.page.stillReaching'
    | 'plus.page.unavailable';
  isError: boolean;
};

const PAID: PlusNotice = {text: 'plus.page.stillReaching', isError: false};

const PURCHASE_NOTICES: Record<PlusPurchaseResult, PlusNotice | undefined> = {
  // Seen only until this phone knows, and the page is a member's.
  success: PAID,
  processing: PAID,
  // They closed the store's sheet. There's nothing to say about it.
  cancelled: undefined,
  pending: {text: 'plus.page.pending', isError: false},
  already_owned: {text: 'plus.page.alreadyOwned', isError: false},
  unavailable: {text: 'plus.page.unavailable', isError: true},
  error: {text: 'plus.page.purchaseError', isError: true},
};

/** After these they've paid, or are about to, and mustn't be asked again. */
const PENDING_RESULTS: readonly PlusPurchaseResult[] = [
  'success',
  'processing',
  'pending',
];

const RESTORE_NOTICES: Record<PlusRestoreResult, PlusNotice> = {
  success: {text: 'plus.page.restored', isError: false},
  nothing_to_restore: {text: 'plus.page.restoreEmpty', isError: false},
  other_account: {text: 'plus.page.otherAccount', isError: false},
  unavailable: {text: 'plus.page.unavailable', isError: true},
  error: {text: 'plus.page.unavailable', isError: true},
};

type PlusPurchase = {
  /** Whether it can be bought in this app at all. Not on the web. */
  isSoldHere: boolean;

  /**
   * What it costs. `undefined` while the store is asked, `null` when it can't be
   * bought right now
   */
  offering: PlusOffering | null | undefined;

  /** What's going on with the store. One thing at a time */
  activity: 'none' | 'buying' | 'restoring';

  notice: PlusNotice | undefined;

  /**
   * They've paid, or somebody has to approve it first, and Plus isn't here yet.
   * There's nothing more to buy, for as long as the page is open
   */
  isPending: boolean;

  /** The store account has it already, and restoring is the way */
  isOwned: boolean;

  buy: () => void;
  restore: () => void;

  /** Ask the store for the price again */
  reload: () => void;
};

/**
 * Buying and restoring Kiroku Plus, for its page. Whoever has it afterwards
 * comes from `usePlus`, never from here.
 *
 * @param isPriceNeeded - whether to ask the store what it costs
 */
function usePlusPurchase(isPriceNeeded: boolean): PlusPurchase {
  const lab = usePlusLab();
  const isSoldHere = getIsSoldHere(lab);
  const [offering, setOffering] = useState<PlusOffering | null>();
  const [request, setRequest] = useState(0);
  const [activity, setActivity] = useState<PlusPurchase['activity']>('none');
  const [notice, setNotice] = useState<PlusNotice>();
  // Not read from the notice: another try to restore changes that one, and must
  // not bring the button to buy back.
  const [standing, setStanding] = useState<'free' | 'pending' | 'owned'>(
    'free',
  );

  const shouldAsk = isPriceNeeded && isSoldHere;
  useEffect(() => {
    if (!shouldAsk) {
      return;
    }
    let isCurrent = true;
    fetchPlusOffering().then(result => {
      if (isCurrent) {
        // The page can only say "a month".
        setOffering(result && isMonthly(result) ? result : null);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [shouldAsk, request]);

  const reload = () => {
    setOffering(undefined);
    setNotice(undefined);
    setRequest(count => count + 1);
  };

  useNetwork({
    onReconnect: () => {
      if (offering === null) {
        reload();
      }
    },
  });

  const buy = () => {
    if (activity !== 'none') {
      return;
    }
    setNotice(undefined);
    setActivity('buying');
    purchasePlus().then(result => {
      setActivity('none');
      setNotice(PURCHASE_NOTICES[result]);
      if (result === 'already_owned') {
        setStanding('owned');
      } else if (PENDING_RESULTS.includes(result)) {
        setStanding('pending');
      }
    });
  };

  const restore = () => {
    if (activity !== 'none') {
      return;
    }
    if (standing !== 'pending') {
      setNotice(undefined);
    }
    setActivity('restoring');
    restorePlus().then(result => {
      setActivity('none');
      // Who has just paid keeps reading that it's on its way.
      if (standing !== 'pending' || result !== 'nothing_to_restore') {
        setNotice(RESTORE_NOTICES[result]);
      }
      if (result === 'other_account') {
        setStanding('owned');
      } else if (result === 'nothing_to_restore' && standing === 'owned') {
        setStanding('free');
      }
    });
  };

  return {
    isSoldHere,
    offering,
    activity,
    notice,
    isPending: standing === 'pending',
    isOwned: standing === 'owned',
    buy,
    restore,
    reload,
  };
}

export default usePlusPurchase;
export type {PlusNotice, PlusPurchase};
