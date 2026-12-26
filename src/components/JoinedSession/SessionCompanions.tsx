import React from 'react';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import MenuItem from '@components/MenuItem';
import Section from '@components/Section';
import {useFirebase} from '@context/global/FirebaseContext';
import useJoinedSession from '@hooks/useJoinedSession';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useThemeStyles from '@hooks/useThemeStyles';
import {getPeopleParams} from '@libs/JoinedRoundText';
import {getOtherJoinedPeople} from '@libs/JoinedSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import {isSchemaV2Session} from '@libs/SessionEntries';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

type SessionCompanionsProps = {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;
};

/**
 * On the page of the user's own session that is over: who they were with, which
 * opens everybody's entries, and a way to add people who were there
 * (docs/joined-sessions.md, 4.4). Renders nothing for a session that can't be
 * joined with others', and with joined sessions off.
 */
function SessionCompanions({sessionId, session}: SessionCompanionsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const isEnabled = useJoinedSessionsEnabled();
  const joinedID = session.joined_id;
  const joined = useJoinedSession(joinedID);
  useOpenJoinedSession(joinedID);

  if (
    !isEnabled ||
    session.ongoing ||
    session.shared ||
    !isSchemaV2Session(session)
  ) {
    return null;
  }

  const others = getOtherJoinedPeople(joined, auth.currentUser?.uid);
  // Who they are isn't here and can't be fetched. Opening the invite screen is
  // enough to be in a link, so without them it can't promise there's anybody.
  const isUnknown = !joined && isOffline;

  return (
    <Section
      title={translate('sharedSessionLive.membersScreen.title')}
      titleStyles={styles.sectionTitleSimple}
      childrenStyles={styles.pt3}>
      {joinedID && (others.length > 0 || isUnknown) ? (
        <MenuItem
          wrapperStyle={[styles.ph0, styles.pv1]}
          title={
            others.length > 0
              ? translate('joinedSession.people.with', getPeopleParams(others))
              : translate('joinedSession.people.showEverybody')
          }
          numberOfLinesTitle={2}
          icon={KirokuIcons.Users}
          shouldShowRightIcon
          onPress={() =>
            Navigation.navigate(ROUTES.JOINED_SESSION.getRoute(joinedID))
          }
          testID="session-companions"
        />
      ) : null}
      <MenuItem
        wrapperStyle={[styles.ph0, styles.pv1]}
        title={translate('joinedSession.people.add')}
        numberOfLinesTitle={2}
        icon={KirokuIcons.AddUser}
        shouldShowRightIcon
        onPress={() =>
          Navigation.navigate(
            ROUTES.DRINKING_SESSION_JOINED_INVITE_FRIENDS.getRoute(sessionId),
          )
        }
        testID="session-add-companions"
      />
    </Section>
  );
}

SessionCompanions.displayName = 'SessionCompanions';

export default SessionCompanions;
