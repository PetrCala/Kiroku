import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import SendFriendRequestButton from '@components/Search/SendFriendRequestButton';
import Section from '@components/Section';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {
  getActiveMembers,
  isSessionAdmin,
  mayInviteToSession,
} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type SessionMembersScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.MEMBERS
>;

type MemberRowProps = {
  /** The member the row stands for */
  userID: UserID;

  /** The shared session, for the member's profile and role */
  sharedSession: SharedSession;

  /** The signed-in user */
  currentUserID: UserID | undefined;

  /** What the row says under the name, if anything */
  description?: string;
};

/**
 * One person in the session: their face (the host's with a crown), their name,
 * and what they are there (the host, "You"). Someone the user isn't friends
 * with yet has the friend request button the search shows, with its pending
 * states.
 */
function MemberRow({
  userID,
  sharedSession,
  currentUserID,
  description,
}: MemberRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const profile = sharedSession.member_profiles?.[userID];
  const isSelf = userID === currentUserID;
  const isFriend = !!userData?.friends?.[userID];

  return (
    <View
      style={[styles.flexRow, styles.alignItemsCenter, styles.pv2, styles.gap3]}
      testID={`session-member-${userID}`}>
      <SessionMemberAvatar
        photoUrl={profile?.photo_url}
        isHost={isSessionAdmin(sharedSession, userID)}
        place="list"
      />
      <View style={styles.flex1}>
        <Text style={[styles.textNormal, styles.textStrong]} numberOfLines={1}>
          {profile?.display_name ?? translate('common.unknown')}
        </Text>
        {description ? (
          <Text
            style={styles.textLabelSupporting}
            numberOfLines={1}
            testID={`session-member-role-${userID}`}>
            {description}
          </Text>
        ) : null}
      </View>
      {isSelf || isFriend || !currentUserID ? null : (
        <SendFriendRequestButton
          userFrom={currentUserID}
          userTo={userID}
          requestStatus={userData?.friend_requests?.[userID]}
          alreadyAFriend={false}
        />
      )}
    </View>
  );
}

/**
 * Who is in a shared session (RFC §4.4, §7): everyone in it now, the host
 * first, and below them the people invited who haven't answered yet. From
 * here the user befriends someone they met at the table, and, when they may
 * invite, invites more people.
 */
function SessionMembersScreen({route}: SessionMembersScreenProps) {
  const {sessionId} = route.params;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const isEnabled = useSharedSessionsEnabled();
  const [sharedSession] = useOnyx(
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`,
  );
  useOpenSharedSession(sessionId, true);

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const currentUserID = auth.currentUser?.uid;
  const members = getActiveMembers(sharedSession);
  const invited = Object.entries(sharedSession?.members ?? {})
    .filter(
      ([, member]) => member?.status === CONST.SESSION.MEMBER_STATUS.INVITED,
    )
    .sort(([, a], [, b]) => (a.invited_at ?? 0) - (b.invited_at ?? 0))
    .map(([userID]) => userID);
  const canInvite =
    sharedSession?.ongoing === true &&
    mayInviteToSession(sharedSession, currentUserID);

  const describe = (userID: UserID) => {
    const parts = [
      userID === currentUserID
        ? translate('sharedSessionLive.drinkOwner.you')
        : null,
      isSessionAdmin(sharedSession, userID)
        ? translate('sharedSessionLive.membersScreen.host')
        : null,
    ].filter((part): part is string => !!part);
    return parts.length > 0 ? parts.join(' · ') : undefined;
  };

  const renderBody = () => {
    if (!sharedSession?.members) {
      return (
        <View
          style={[styles.flex1, styles.justifyContentCenter, styles.p5]}
          testID="session-members-loading">
          {isOffline ? (
            <Text style={[styles.textNormal, styles.textAlignCenter]}>
              {translate('sharedSessionLive.membersScreen.offline')}
            </Text>
          ) : (
            <FlexibleLoadingIndicator />
          )}
        </View>
      );
    }
    return (
      <ScrollView contentContainerStyle={styles.pb5}>
        <Section
          title={translate('sharedSessionLive.membersScreen.inSession', {
            count: members.length,
          })}
          titleStyles={styles.sectionTitleSimple}
          childrenStyles={styles.pt2}>
          {members.map(({userID}) => (
            <MemberRow
              key={userID}
              userID={userID}
              sharedSession={sharedSession}
              currentUserID={currentUserID}
              description={describe(userID)}
            />
          ))}
        </Section>
        {invited.length > 0 ? (
          <Section
            title={translate('sharedSessionLive.membersScreen.invited', {
              count: invited.length,
            })}
            titleStyles={styles.sectionTitleSimple}
            childrenStyles={styles.pt2}>
            {invited.map(userID => (
              <MemberRow
                key={userID}
                userID={userID}
                sharedSession={sharedSession}
                currentUserID={currentUserID}
                description={translate(
                  'sharedSessionLive.membersScreen.notAnswered',
                )}
              />
            ))}
          </Section>
        ) : null}
      </ScrollView>
    );
  };

  return (
    <ScreenWrapper
      testID={SessionMembersScreen.displayName}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('sharedSessionLive.membersScreen.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      {renderBody()}
      {canInvite ? (
        <BottomActionBar>
          <Button
            large
            success
            style={styles.bottomTabButton}
            text={translate('sharedSessionLive.membersScreen.invite')}
            onPress={() =>
              Navigation.navigate(
                ROUTES.DRINKING_SESSION_INVITE.getRoute(sessionId),
              )
            }
            testID="session-members-invite"
          />
        </BottomActionBar>
      ) : null}
    </ScreenWrapper>
  );
}

SessionMembersScreen.displayName = 'SessionMembersScreen';

export default SessionMembersScreen;
