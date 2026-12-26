import {useCallback} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, UserDataList} from '@src/types/onyx';
import type {SessionMemberProfile} from '@src/types/onyx/DrinkingSession';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useJoinedSession from './useJoinedSession';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

type PersonProfiles = Record<UserID, SessionMemberProfile>;

/** Names and photos, in the shape a link and a shared session have them. */
type RoundProfiles = {
  /** By user id. Somebody who is on neither side of it is missing. */
  member_profiles: PersonProfiles;
};

/** Everybody named by the drinks of a session: who poured, and for whom. */
function getRoundPeople(session: DrinkingSession): string[] {
  const people = Object.values(session.entries ?? {}).flatMap(entry => [
    entry?.poured_by,
    ...Object.values(entry?.round_targets ?? {}),
  ]);
  return [...new Set(people)].filter(
    (userID): userID is string => typeof userID === 'string',
  );
}

/** The names and photos the friends list has for these people. */
function pickProfiles(
  list: OnyxEntry<UserDataList>,
  userIDs: string[],
): PersonProfiles {
  return Object.fromEntries(
    userIDs.flatMap(userID => {
      const profile = list?.[userID]?.profile;
      return profile
        ? [
            [
              userID,
              {
                display_name: profile.display_name,
                photo_url: profile.photo_url,
              },
            ],
          ]
        : [];
    }),
  );
}

/**
 * The people behind the rounds in the user's own session. The link names those
 * who are in it, and the friends list the ones who have left, or all of them
 * once the user has.
 *
 * `undefined` with joined sessions off: a drink then says nothing of a round.
 */
function useRoundProfiles(session: DrinkingSession): RoundProfiles | undefined {
  const isEnabled = useJoinedSessionsEnabled();
  const linked = useJoinedSession(session.joined_id)?.member_profiles;
  const unlinkedIDs = isEnabled
    ? getRoundPeople(session)
        .filter(userID => !linked?.[userID])
        .join(',')
    : '';
  // With nobody to look up it stays the same, whatever the list does.
  const selectKnown = useCallback(
    (list: OnyxEntry<UserDataList>) =>
      pickProfiles(list, unlinkedIDs.split(',')),
    [unlinkedIDs],
  );
  const [known] = useOnyx(ONYXKEYS.USER_DATA_LIST, {selector: selectKnown});

  return isEnabled ? {member_profiles: {...known, ...linked}} : undefined;
}

export default useRoundProfiles;
export type {RoundProfiles};
