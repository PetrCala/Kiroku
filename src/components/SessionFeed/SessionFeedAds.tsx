import type {FlashListRef, ViewToken} from '@shopify/flash-list';
import React, {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {Dispatch, Ref, RefObject, SetStateAction} from 'react';
import openAdTarget from '@components/PlusAds/openAdTarget';
import useHomeLook from '@hooks/useHomeLook';
import useNudge from '@hooks/useNudge';
import usePlus from '@hooks/usePlus';
import * as HomeLook from '@libs/Plus/homeLook';
import {feedAdPositions} from '@libs/Plus/nudges';
import type {PlusAdId} from '@libs/Plus/plan';
import type {FeedEntry} from '@libs/SessionFeed';
import {addFeedAds, getPassedFeedAds, isFeedAd, isSameFeed} from './feedAds';
import type {FeedAdSlot} from './feedAds';
import {isSuggestionsRow} from './suggestionsRow';
import type {HomeFeedRow} from './suggestionsRow';

/** The feed without ads. */
const NO_SLOTS: FeedAdSlot[] = [];

type SessionFeedAdsHandle = {
  /** Tell it what's on screen, whenever that changes */
  noticeRows: (viewableRows: Array<ViewToken<HomeFeedRow>>) => void;

  /** They tapped an ad's button */
  open: (slot: FeedAdSlot) => void;

  /** They tapped its X */
  close: (slot: FeedAdSlot) => void;

  /**
   * The sessions are gone, for a moment. Home does that as a session starts, and
   * then they come back without the ads: those would be drawn all over again
   */
  clear: () => void;
};

type SessionFeedAdsProps = {
  ref: Ref<SessionFeedAdsHandle>;

  /** The feed's cards, without the ads */
  entries: FeedEntry[];

  listRef: RefObject<FlashListRef<HomeFeedRow> | null>;

  /**
   * Whether the list knows where its first row starts, without which it can't
   * say what's on the screen
   */
  isMeasured: boolean;

  /** Change the places that have an ad now */
  setSlots: Dispatch<SetStateAction<FeedAdSlot[]>>;
};

/**
 * The last row that's on the screen at least in part, or -1 for none. Counted
 * without the friend suggestions, which the places of the ads don't know about.
 */
function getLastVisibleRow(list: FlashListRef<HomeFeedRow> | null): number {
  try {
    const lastRow = list?.computeVisibleIndices().endIndex ?? -1;
    const suggestionsRow = list?.props.data?.findIndex(isSuggestionsRow) ?? -1;
    return suggestionsRow !== -1 && suggestionsRow <= lastRow
      ? lastRow - 1
      : lastRow;
  } catch {
    // It throws until the list has been laid out, when nothing shows yet.
    return -1;
  }
}

/**
 * Decides on our own ads among the sessions of the Home feed (docs/premium.md,
 * 4). It draws nothing: `SessionFeed` keeps the places and draws what's in them.
 * There's one while the plan is on, and it's a component of its own so that the
 * feed has nothing to do with ads until a place changes, nor this with the feed
 * until a session does.
 *
 * The rows only ever change below the screen, or with a session that somebody
 * deletes (`keepOffSuggestions`). The one exception is the ad that they just
 * closed or opened, which goes at once. Another one they had
 * already scrolled past stays where it is, or the sessions in front of them
 * would jump, until it's below the screen as well. That holds when a new visit
 * begins too, whether it has ads of its own or none.
 *
 * With Plus, with the plan off and while a session is live they all go, wherever
 * they are. One that starts from Home takes them away when Home is back in front.
 */
function SessionFeedAds({
  ref,
  entries,
  listRef,
  isMeasured,
  setSlots,
}: SessionFeedAdsProps) {
  const nudge = useNudge('FEED_CARD');
  const {isPlanOn, hasPlus, plan} = usePlus();
  const isLive = useHomeLook(isPlanOn, look => look.isSessionLive);
  const visitNo = useHomeLook(isPlanOn, look => look.visitNo);
  // They closed or opened one, so no others are coming.
  const [isAnswered, setIsAnswered] = useState(false);

  // Until there's a new one: the one they answered may take a moment to go.
  const hasNudge = !!nudge;
  const [hadNudge, setHadNudge] = useState(hasNudge);
  if (hasNudge !== hadNudge) {
    setHadNudge(hasNudge);
    if (hasNudge) {
      setIsAnswered(false);
    }
  }

  // The one in view, as the list last said it. It only does when other rows come
  // into view, not when an ad is taken out of them.
  const visibleAdRef = useRef<PlusAdId>(undefined);

  // Before anything is painted, so that Home comes back without them. With the
  // plan off there's nobody left to take them away later.
  const canStay = hasNudge || (isPlanOn && !hasPlus && !isLive);
  useLayoutEffect(() => {
    if (canStay) {
      return;
    }
    visibleAdRef.current = undefined;
    setSlots(NO_SLOTS);
  }, [canStay, setSlots]);
  useLayoutEffect(() => () => setSlots(NO_SLOTS), [setSlots]);

  // None are due any more, or not on this visit. What's left goes as soon as
  // that moves nothing.
  const isOver = !hasNudge || isAnswered;
  useEffect(() => {
    if (!isOver) {
      return;
    }
    const lastVisibleRow = getLastVisibleRow(listRef.current);
    setSlots(current => getPassedFeedAds(entries, current, lastVisibleRow));
  }, [isOver, entries, listRef, setSlots]);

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
    // Behind a session's screen it's still the last look at Home that counts.
    if (!ads || !isMeasured || isAnswered || HomeLook.isHeld()) {
      return;
    }
    const ids = ads.map(({id}) => id);
    const offer = ids.join();
    const isNewOffer = offer !== offerRef.current;
    offerRef.current = offer;
    const lastVisibleRow = getLastVisibleRow(listRef.current);
    const positions = feedAdPositions(entries.length, plan);
    setSlots(current =>
      addFeedAds(
        entries,
        isNewOffer
          ? getPassedFeedAds(entries, current, lastVisibleRow)
          : current,
        {ids, positions},
        lastVisibleRow,
      ),
    );
    // With every visit too: the places may have been cleared since the last.
  }, [ads, entries, plan, isMeasured, isAnswered, visitNo, listRef, setSlots]);

  // It counts when it comes into view, and again when it's still there on
  // another visit.
  const onShown = nudge?.onShown;
  useEffect(() => {
    if (!visibleAdRef.current) {
      return;
    }
    onShown?.(visibleAdRef.current);
  }, [onShown, visitNo]);

  useImperativeHandle(ref, () => {
    const takeAway = (slot: FeedAdSlot) => {
      visibleAdRef.current = undefined;
      setIsAnswered(true);
      setSlots(current => current.filter(({index}) => index !== slot.index));
    };
    return {
      noticeRows: viewableRows => {
        const row = viewableRows
          .flatMap(({item}) => (isSuggestionsRow(item) ? [] : [item]))
          .find(isFeedAd);
        const visibleAd = row?.adSlot.id;
        const isInView = visibleAd === visibleAdRef.current;
        visibleAdRef.current = visibleAd;
        // Behind another screen nobody sees it.
        if (HomeLook.isHeld()) {
          return;
        }
        if (visibleAd && !isInView) {
          onShown?.(visibleAd);
        }
        if (!isOver) {
          return;
        }
        const lastVisibleRow = getLastVisibleRow(listRef.current);
        setSlots(current => getPassedFeedAds(entries, current, lastVisibleRow));
      },
      open: slot => {
        lastNudgeRef.current?.onOpen();
        takeAway(slot);
        openAdTarget(slot.id, 'feed_card');
      },
      close: slot => {
        lastNudgeRef.current?.onDismiss();
        takeAway(slot);
      },
      clear: () => {
        visibleAdRef.current = undefined;
        setSlots(NO_SLOTS);
      },
    };
  }, [isOver, entries, onShown, listRef, setSlots]);

  return null;
}

SessionFeedAds.displayName = 'SessionFeedAds';

/**
 * The list is a new one with every drink of a session that's still running,
 * which isn't in the feed. Then there's nothing to decide, and neither is there
 * while the feed has nothing in it.
 */
const areFeedAdsPropsEqual = (
  {entries, ...rest}: SessionFeedAdsProps,
  {entries: nextEntries, ...nextRest}: SessionFeedAdsProps,
) =>
  !nextRest.isMeasured ||
  (rest.ref === nextRest.ref &&
    rest.listRef === nextRest.listRef &&
    rest.isMeasured === nextRest.isMeasured &&
    rest.setSlots === nextRest.setSlots &&
    isSameFeed(entries, nextEntries));

export default React.memo(SessionFeedAds, areFeedAdsPropsEqual);
export {NO_SLOTS};
export type {SessionFeedAdsHandle};
