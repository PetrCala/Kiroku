import {useEffect, useState} from 'react';
import useNetwork from '@hooks/useNetwork';
import usePlusLab from '@hooks/usePlusLab';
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
import {getOwnStore, isMonthly} from './plusTexts';

/** What the page tells about the last try, and whether it's bad news. */
type PlusNotice = {
  text:
    | 'plus.page.alreadyOwned'
    | 'plus.page.pending'
    | 'plus.page.purchaseError'
    | 'plus.page.restoreEmpty'
    | 'plus.page.restored'
    | 'plus.page.unavailable';
  isError: boolean;
};

const PURCHASE_NOTICES: Record<PlusPurchaseResult, PlusNotice | undefined> = {
  success: undefined,
  // They closed the store's sheet. There's nothing to say about it.
  cancelled: undefined,
  pending: {text: 'plus.page.pending', isError: false},
  already_owned: {text: 'plus.page.alreadyOwned', isError: false},
  unavailable: {text: 'plus.page.unavailable', isError: true},
  error: {text: 'plus.page.purchaseError', isError: true},
};

const RESTORE_NOTICES: Record<PlusRestoreResult, PlusNotice> = {
  success: {text: 'plus.page.restored', isError: false},
  nothing_to_restore: {text: 'plus.page.restoreEmpty', isError: false},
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

  /** A payment waits for somebody's approval, so there's nothing more to buy */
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
  const isSoldHere = !!getOwnStore() || lab?.store?.isOn === true;
  const [offering, setOffering] = useState<PlusOffering | null>();
  const [request, setRequest] = useState(0);
  const [activity, setActivity] = useState<PlusPurchase['activity']>('none');
  const [notice, setNotice] = useState<PlusNotice>();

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
    });
  };

  const restore = () => {
    if (activity !== 'none') {
      return;
    }
    setNotice(undefined);
    setActivity('restoring');
    restorePlus().then(result => {
      setActivity('none');
      setNotice(RESTORE_NOTICES[result]);
    });
  };

  return {
    isSoldHere,
    offering,
    activity,
    notice,
    isPending: notice === PURCHASE_NOTICES.pending,
    isOwned: notice === PURCHASE_NOTICES.already_owned,
    buy,
    restore,
    reload,
  };
}

export default usePlusPurchase;
export type {PlusNotice, PlusPurchase};
