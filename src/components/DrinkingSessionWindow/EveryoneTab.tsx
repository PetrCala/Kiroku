import React, {useDeferredValue} from 'react';
import {View} from 'react-native';
import JoinedInvitedPeople from '@components/JoinedSession/JoinedInvitedPeople';
import JoinedPageOthers from '@components/JoinedSession/JoinedPageOthers';
import JoinedPageRow from '@components/JoinedSession/JoinedPageRow';
import JoinedPendingRow from '@components/JoinedSession/JoinedPendingRow';
import MenuItem from '@components/MenuItem';
import {useUserData} from '@components/OnyxProvider';
import ScrollView from '@components/ScrollView';
import openFeedProfile from '@components/SessionFeed/openFeedProfile';
import openFeedSession from '@components/SessionFeed/openFeedSession';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useIsOnScreen from '@hooks/useIsOnScreen';
import useJoinedRows from '@hooks/useJoinedRows';
import useJoinedSession from '@hooks/useJoinedSession';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useNow from '@hooks/useNow';
import useOpenJoinedEntries from '@hooks/useOpenJoinedEntries';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  DrinkingSessionId,
  JoinedSessionId,
} from '@src/types/onyx';
import getEveryoneOnTab from './getEveryoneOnTab';

type EveryoneTabProps = {
  /** The user's own live session, as the Add tab has it */
  sessionId: DrinkingSessionId;
  session: DrinkingSession;

  /** The link it's in */
  joinedID: JoinedSessionId;

  /** Whether it's the tab on screen. The others' sessions are read only then. */
  isInFront: boolean;

  /** Ask whether to take the user's session out of the link */
  onLeavePress: () => void;
};

/**
 * The live screen's third tab (docs/joined-sessions.md, 8.3), there while the user
 * is out with somebody: a row for everybody with their running numbers, the user's
 * own first, who else is there, who was asked, and the way out. The user's own
 * numbers are the session on the Add tab, so the two are always the same.
 */
function EveryoneTab({
  sessionId,
  session,
  joinedID,
  isInFront,
  onLeavePress,
}: EveryoneTabProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const userID = auth.currentUser?.uid;
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const joined = useJoinedSession(joinedID);
  // One "now" for every row, so that they agree.
  const now = useNow(useIsOnScreen());
  useOpenJoinedEntries(isInFront ? joinedID : undefined);
  // Out of sight somebody else's drink waits for whatever is on the Add tab.
  const latestRows = useJoinedRows(joinedID, isInFront);
  const deferredRows = useDeferredValue(latestRows);
  const {rows, asOf, statedAsOf} = isInFront ? latestRows : deferredRows;

  if (!joined || !userID) {
    return null;
  }

  const {own, people, others} = getEveryoneOnTab(
    {ownerID: userID, sessionId, session, isOwn: true},
    rows,
    joined,
    userDataList,
    ownPreferences,
    now,
  );
  const isLastRow = (index: number) =>
    others.length === 0 && index === people.length - 1;

  return (
    <ScrollView
      style={styles.flex1}
      contentContainerStyle={[styles.pt2, styles.pb5]}>
      <View style={styles.ph4}>
        <View style={styles.sessionFeedCard}>
          {!!own && (
            <JoinedPageRow
              part={own}
              now={now}
              asOf={asOf}
              statedAsOf={statedAsOf}
              isRunning
              isAtBottom={isLastRow(-1)}
              isPlain
            />
          )}
          {people.map(({row, part}, index) =>
            part ? (
              <JoinedPageRow
                key={row.userID}
                part={part}
                now={now}
                asOf={asOf}
                statedAsOf={statedAsOf}
                isRunning
                isAtBottom={isLastRow(index)}
                isPlain
                onOpen={openFeedSession}
                onOpenProfile={openFeedProfile}
              />
            ) : (
              <JoinedPendingRow
                key={row.userID}
                row={row}
                statedAsOf={statedAsOf}
              />
            ),
          )}
          {others.length > 0 && (
            <JoinedPageOthers
              people={others}
              isRunning
              statedAsOf={statedAsOf}
              canAddFriends
            />
          )}
        </View>
        <JoinedInvitedPeople joined={joined} isCompact />
      </View>
      <View style={styles.ph2}>
        <MenuItem
          wrapperStyle={styles.sectionMenuItem}
          title={translate('joinedSession.people.invite')}
          titleStyle={styles.plainSectionTitle}
          shouldShowRightIcon
          hoverAndPressStyle={styles.hoveredComponentBG}
          onPress={() =>
            Navigation.navigate(
              ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(sessionId),
            )
          }
          isPaneMenu
          testID="session-everyone-invite"
        />
        <MenuItem
          wrapperStyle={styles.sectionMenuItem}
          title={translate('joinedSession.people.seePhotosAndCaptions')}
          titleStyle={styles.plainSectionTitle}
          shouldShowRightIcon
          hoverAndPressStyle={styles.hoveredComponentBG}
          onPress={() =>
            Navigation.navigate(ROUTES.JOINED_SESSION.getRoute(joinedID))
          }
          isPaneMenu
          testID="session-everyone-page"
        />
        <MenuItem
          wrapperStyle={styles.sectionMenuItem}
          title={translate('joinedSessionPage.leave')}
          titleStyle={styles.plainSectionTitle}
          description={translate('joinedSessionPage.leaveDescription')}
          hoverAndPressStyle={styles.hoveredComponentBG}
          onPress={onLeavePress}
          disabled={isOffline}
          isPaneMenu
          testID="joined-leave"
        />
      </View>
    </ScrollView>
  );
}

EveryoneTab.displayName = 'EveryoneTab';

export default EveryoneTab;
export type {EveryoneTabProps};
