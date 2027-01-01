import React from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Section from '@components/Section';
import SessionMemberAvatar from '@components/SessionJoin/SessionMemberAvatar';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useLocalize from '@hooks/useLocalize';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import {getClaimableCount} from '@libs/SharedSessionRights';
import {getMemberDrinkTallies} from '@libs/SharedSessionTimeline';
import {getActiveMembers, isSessionAdmin} from '@libs/SharedSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';
import ClaimDrinksDoor from './ClaimDrinksDoor';

type SharedSessionPeopleProps = {
  /** The shared session */
  sessionId: DrinkingSessionId;

  /** The user's own copy of it: their drinks count from here */
  session: DrinkingSession;
};

/**
 * Everyone in a shared session (the host with a crown) and how many drinks each
 * had, on the session's summary. The user's own numbers above stay theirs alone
 * (RFC §4.5); this is where the rest of the table shows, with the way to the
 * drinks nobody has claimed. Reads the whole session when the page comes into
 * focus, and shows nothing until this device holds it.
 */
function SharedSessionPeople({sessionId, session}: SharedSessionPeopleProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const isEnabled = useSharedSessionsEnabled();
  const [sharedSession] = useOnyx(
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`,
  );
  useOpenSharedSession(sessionId, true);

  const members = getActiveMembers(sharedSession);
  const userID = auth.currentUser?.uid;
  // Alone in it, the numbers above already say everything, unless there are
  // drinks left to claim.
  if (
    !isEnabled ||
    (members.length < 2 && getClaimableCount(sharedSession, userID) === 0)
  ) {
    return null;
  }
  const tallies = getMemberDrinkTallies(
    session,
    sharedSession,
    userID,
    members.map(member => member.userID),
  );

  return (
    <Section
      title={translate('sharedSessionLive.summary.title')}
      titleStyles={styles.sectionTitleSimple}
      childrenStyles={styles.pt3}>
      <View testID="session-summary-people">
        {tallies.map(({userID: memberId, count}, index) => {
          const profile = sharedSession?.member_profiles?.[memberId];
          const name =
            memberId === userID
              ? translate('sharedSessionLive.drinkOwner.you')
              : (profile?.display_name ?? translate('common.unknown'));
          return (
            <View
              key={memberId}
              style={[
                styles.flexRow,
                styles.alignItemsCenter,
                styles.gap3,
                index > 0 && styles.mt3,
              ]}
              testID={`session-summary-member-${memberId}`}>
              <SessionMemberAvatar
                photoUrl={profile?.photo_url}
                isHost={isSessionAdmin(sharedSession, memberId)}
                place="summary"
              />
              <Text style={[styles.textNormal, styles.flex1]} numberOfLines={1}>
                {name}
              </Text>
              <Text
                style={[styles.textNormal, styles.textStrong]}
                accessibilityLabel={translate(
                  'sharedSessionLive.summary.drinkCount',
                  {count},
                )}>
                {count}
              </Text>
            </View>
          );
        })}
        <ClaimDrinksDoor
          sessionId={sessionId}
          sharedSession={sharedSession}
          userID={userID}
          style={[styles.alignSelfStart, styles.mt3, styles.pl0]}
        />
      </View>
    </Section>
  );
}

SharedSessionPeople.displayName = 'SharedSessionPeople';

export default SharedSessionPeople;
