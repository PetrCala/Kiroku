import type {FlashListRef, ViewToken} from '@shopify/flash-list';
import type {RefObject} from 'react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import openAdTarget from '@components/PlusAds/openAdTarget';
import useNudge from '@hooks/useNudge';
import usePlus from '@hooks/usePlus';
import {feedAdPositions} from '@libs/Plus/nudges';
import type {PlusAdId} from '@libs/Plus/plan';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import {addFeedAds, getPassedFeedAds, isFeedAd, placeFeedAds} from './feedAds';
import type {FeedAdSlot, FeedRow} from './feedAds';

const NO_SLOTS: FeedAdSlot[] = [];

const isLiveSelector = (session: OnyxEntry<DrinkingSession>) =>
  !!session?.ongoing;

type UseFeedAds = {
  /** The feed with its ads. The very same list while there are none */
  rows: FeedRow[];

  /** Tell it what's on screen, whenever that changes */
  onViewableRows: (viewableRows: Array<ViewToken<FeedRow>>) => void;

  /** They tapped an ad's button, or its X */
  openAd: (slot: FeedAdSlot) => void;
  closeAd: (slot: FeedAdSlot) => void;
};

/** The last row that's on the screen at least in part, or -1 for none. */
function getLastVisibleRow(list: FlashListRef<FeedRow> | null): number {
  try {
    return list?.computeVisibleIndices().endIndex ?? -1;
  } catch {
    // It throws until the list has been laid out, when nothing shows yet.
    return -1;
  }
}

/**
 * Our own ads among the sessions of the Home feed (docs/premium.md, 4).
 *
 * The rows only ever change below the screen. The one exception is the ad that
 * somebody just closed or opened, which goes at once. Another one they had
 * already scrolled past stays where it is, or the sessions in front of them
 * would jump, until it's below the screen as well. That holds when a new visit
 * begins too, whether it has ads of its own or none.
 *
 * With Plus, with the plan off and while a session is live they all go, wherever
 * they are.
 *
 * @param isMeasured - whether the list knows where its first row starts, without
 *   which it can't say what's on the screen
 */
function useFeedAds(
  items: SessionFeedItem[],
  listRef: RefObject<FlashListRef<FeedRow> | null>,
  isMeasured: boolean,
): UseFeedAds {
  const nudge = useNudge('FEED_CARD');
  const {isPlanOn, hasPlus, plan} = usePlus();
  const [isLive = false] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA, {
    selector: isLiveSelector,
    canBeMissing: true,
  });
  const [slots, setSlots] = useState(NO_SLOTS);
  // They closed or opened one, so no others are coming.
  const [isAnswered, setIsAnswered] = useState(false);
  const [visibleAd, setVisibleAd] = useState<PlusAdId>();

  // Until there's a new one: the one they answered may take a moment to go.
  const hasNudge = !!nudge;
  const [hadNudge, setHadNudge] = useState(hasNudge);
  if (hasNudge !== hadNudge) {
    setHadNudge(hasNudge);
    if (hasNudge) {
      setIsAnswered(false);
    }
  }
  const canStay = hasNudge || (isPlanOn && !hasPlus && !isLive);
  if (!canStay && slots.length > 0) {
    setSlots(NO_SLOTS);
  }

  // None are due any more, or not on this visit. What's left goes as soon as
  // that moves nothing.
  const isOver = !hasNudge || isAnswered;
  useEffect(() => {
    if (!isOver) {
      return;
    }
    const lastVisibleRow = getLastVisibleRow(listRef.current);
    setSlots(current => getPassedFeedAds(items, current, lastVisibleRow));
  }, [isOver, items, listRef]);

  // Such an ad can still be closed, and that counts like any other.
  const lastNudgeRef = useRef(nudge);
  useEffect(() => {
    if (!nudge) {
      return;
    }
    lastNudgeRef.current = nudge;
  }, [nudge]);

  const ads = nudge?.ads;
  const offerRef = useRef('');
  useEffect(() => {
    if (!ads || !isMeasured || isAnswered) {
      return;
    }
    const ids = ads.map(({id}) => id);
    const offer = ids.join();
    const isNewOffer = offer !== offerRef.current;
    offerRef.current = offer;
    const lastVisibleRow = getLastVisibleRow(listRef.current);
    const positions = feedAdPositions(items.length, plan);
    setSlots(current =>
      addFeedAds(
        items,
        isNewOffer ? getPassedFeedAds(items, current, lastVisibleRow) : current,
        {ids, positions},
        lastVisibleRow,
      ),
    );
  }, [ads, items, plan, isMeasured, isAnswered, listRef]);

  const onShown = nudge?.onShown;
  useEffect(() => {
    if (!visibleAd) {
      return;
    }
    onShown?.(visibleAd);
  }, [visibleAd, onShown]);

  const onViewableRows = useCallback(
    (viewableRows: Array<ViewToken<FeedRow>>) => {
      const row = viewableRows.map(({item}) => item).find(isFeedAd);
      setVisibleAd(row?.adSlot.id);
      if (!isOver) {
        return;
      }
      const lastVisibleRow = getLastVisibleRow(listRef.current);
      setSlots(current => getPassedFeedAds(items, current, lastVisibleRow));
    },
    [isOver, items, listRef],
  );

  const takeAway = (slot: FeedAdSlot) => {
    setIsAnswered(true);
    setSlots(current => current.filter(({index}) => index !== slot.index));
  };
  const closeAd = (slot: FeedAdSlot) => {
    lastNudgeRef.current?.onDismiss();
    takeAway(slot);
  };
  const openAd = (slot: FeedAdSlot) => {
    lastNudgeRef.current?.onOpen();
    takeAway(slot);
    openAdTarget(slot.id, 'feed_card');
  };

  const rows = useMemo(() => placeFeedAds(items, slots), [items, slots]);
  return {rows, onViewableRows, openAd, closeAd};
}

export default useFeedAds;
export type {UseFeedAds};
