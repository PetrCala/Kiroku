import React, {useState} from 'react';
import JoinedFeedCard from '@components/SessionFeed/JoinedFeedCard';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import useToday from '@hooks/useToday';
import getJoinedNightSamples from './getJoinedNightSamples';

// The cards are decoration and can't be opened.
const noop = () => {};

/**
 * Joined sessions, for 1.0.6 (docs/whats-new.md, 8.2): the Home card of a night
 * two people had together, and an ordinary one under it.
 */
function JoinedNightPicture() {
  const [now] = useState(() => Date.now());
  const {people, friend} = getJoinedNightSamples(useToday());

  return (
    <>
      <JoinedFeedCard
        joinedID="whats-new-sample-joined"
        people={people}
        now={now}
        onOpen={noop}
        onOpenProfile={noop}
        onOpenJoined={noop}
        onOpenMenu={noop}
      />
      <SessionFeedCard
        item={friend.item}
        profile={friend.profile}
        preferences={friend.preferences}
        now={now}
        onOpen={noop}
        onOpenMenu={noop}
      />
    </>
  );
}

JoinedNightPicture.displayName = 'JoinedNightPicture';

export default JoinedNightPicture;
