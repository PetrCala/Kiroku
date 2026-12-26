import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import JoinedInvitedPeople from '@components/JoinedSession/JoinedInvitedPeople';
import JoinedPersonRow from '@components/JoinedSession/JoinedPersonRow';
import LeaveJoinedSessionModal from '@components/JoinedSession/LeaveJoinedSessionModal';
import MenuItem from '@components/MenuItem';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useJoinedSession from '@hooks/useJoinedSession';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import {getJoinedPeople} from '@libs/JoinedSessionUtils';
import type {JoinedPerson} from '@libs/JoinedSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {openJoinedSession} from '@userActions/JoinedSession';
import type {JoinedSessionResult} from '@userActions/JoinedSession';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import JoinedSessionStatus from './JoinedSessionStatus';

type JoinedPeopleScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.JOINED_PEOPLE
>;

/**
 * Who the user is out with (docs/joined-sessions.md, 8.3): everybody whose
 * session is joined with theirs, still out or gone home, and who was asked. From
 * here they befriend somebody they met at the table, invite more people, look at
 * everybody's drinks, or take their own session out of it.
 */
function JoinedPeopleScreen({route}: JoinedPeopleScreenProps) {
  const {sessionId} = route.params;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const isEnabled = useJoinedSessionsEnabled();
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];
  const [isLeaveVisible, setIsLeaveVisible] = useState(false);
  const liveSession =
    ongoingSession?.id === sessionId ? ongoingSession : undefined;
  const session = storedSession ?? liveSession;
  const joinedID = session?.joined_id;
  const joined = useJoinedSession(joinedID);
  const [lastRead, setLastRead] = useState<JoinedSessionResult['kind']>();
  useOpenJoinedSession(joinedID, setLastRead);

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const currentUserID = auth.currentUser?.uid;
  const people = getJoinedPeople(joined);
  const isLive = liveSession?.ongoing ?? storedSession?.ongoing ?? false;

  const describe = ({userID, member}: JoinedPerson): string => {
    const {ended_at: endedAt} = member;
    const state = endedAt
      ? translate('joinedSession.people.endedAt', {
          time: DateUtils.getLocalizedTime(endedAt, session?.timezone),
        })
      : translate('joinedSession.people.stillOut');
    return userID === currentUserID
      ? `${translate('sharedSessionLive.drinkOwner.you')} · ${state}`
      : state;
  };

  const renderBody = () => {
    if (!joined) {
      // `ok` is there in a moment.
      if (joinedID && !isOffline && lastRead && lastRead !== 'ok') {
        return (
          <JoinedSessionStatus
            status={lastRead === 'not_found' ? 'gone' : 'failed'}
            refresh={() =>
              openJoinedSession(joinedID).then(({kind}) => setLastRead(kind))
            }
          />
        );
      }
      const isWaiting = !!joinedID && !isOffline;
      return (
        <View
          style={[styles.flex1, styles.justifyContentCenter, styles.p5]}
          testID="joined-people-empty">
          {isWaiting ? (
            <FlexibleLoadingIndicator />
          ) : (
            <Text style={[styles.textNormal, styles.textAlignCenter]}>
              {translate(
                joinedID
                  ? 'sharedSessionLive.membersScreen.offline'
                  : 'joinedSessionPage.alone',
              )}
            </Text>
          )}
        </View>
      );
    }
    return (
      <ScrollView contentContainerStyle={styles.pb5}>
        <Section
          title={translate('joinedSession.people.joined', {
            count: people.length,
          })}
          titleStyles={styles.sectionTitleSimple}
          childrenStyles={styles.pt2}>
          {people.map(person => (
            <JoinedPersonRow
              key={person.userID}
              userID={person.userID}
              joined={joined}
              description={describe(person)}
              descriptionTestID={
                person.member.ended_at
                  ? `joined-member-ended-${person.userID}`
                  : `joined-member-out-${person.userID}`
              }
            />
          ))}
        </Section>
        <JoinedInvitedPeople joined={joined} />
        {people.length > 1 ? (
          <Section
            title={translate('joinedSessionPage.title')}
            titleStyles={styles.sectionTitleSimple}
            childrenStyles={styles.pt3}>
            <MenuItem
              wrapperStyle={[styles.ph0, styles.pv1]}
              title={translate('joinedSession.people.showEverybody')}
              icon={KirokuIcons.Beer}
              shouldShowRightIcon
              onPress={() =>
                Navigation.navigate(ROUTES.JOINED_SESSION.getRoute(joined.id))
              }
              testID="joined-people-everybody"
            />
            <MenuItem
              wrapperStyle={[styles.ph0, styles.pv1]}
              title={translate('joinedSessionPage.leave')}
              description={translate('joinedSessionPage.leaveDescription')}
              icon={KirokuIcons.Exit}
              onPress={() => setIsLeaveVisible(true)}
              disabled={isOffline}
              testID="joined-leave"
            />
          </Section>
        ) : null}
      </ScrollView>
    );
  };

  return (
    <ScreenWrapper testID={JoinedPeopleScreen.displayName}>
      <HeaderWithBackButton
        title={translate('sharedSessionLive.membersScreen.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      {renderBody()}
      <LeaveJoinedSessionModal
        sessionId={sessionId}
        isVisible={isLeaveVisible}
        onClose={() => setIsLeaveVisible(false)}
        onLeft={() => Navigation.goBack()}
      />
      <BottomActionBar>
        <Button
          large
          success
          style={styles.bottomTabButton}
          text={translate('sharedSessionLive.membersScreen.invite')}
          onPress={() =>
            Navigation.navigate(
              (isLive
                ? ROUTES.DRINKING_SESSION_JOINED_INVITE
                : ROUTES.DRINKING_SESSION_JOINED_INVITE_FRIENDS
              ).getRoute(sessionId),
            )
          }
          testID="session-members-invite"
        />
      </BottomActionBar>
    </ScreenWrapper>
  );
}

JoinedPeopleScreen.displayName = 'JoinedPeopleScreen';

export default JoinedPeopleScreen;
