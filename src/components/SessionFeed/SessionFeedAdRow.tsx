import type {RefObject} from 'react';
import React from 'react';
import PlusFeedCard from '@components/PlusAds/PlusFeedCard';
import type {FeedAdSlot} from './feedAds';
import type {SessionFeedAdsHandle} from './SessionFeedAds';

type SessionFeedAdRowProps = {
  slot: FeedAdSlot;

  /** Who decides on the ads */
  adsRef: RefObject<SessionFeedAdsHandle | null>;
};

/** An ad's row in the feed. The list draws its rows again more often than that. */
function SessionFeedAdRow({slot, adsRef}: SessionFeedAdRowProps) {
  return (
    <PlusFeedCard
      id={slot.id}
      onOpen={() => adsRef.current?.open(slot)}
      onClose={() => adsRef.current?.close(slot)}
    />
  );
}

SessionFeedAdRow.displayName = 'SessionFeedAdRow';

export default React.memo(SessionFeedAdRow);
