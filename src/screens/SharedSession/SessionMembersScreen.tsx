import type {StackScreenProps} from '@react-navigation/stack';
import {useIsFocused} from '@react-navigation/native';
import React, {useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import SessionOpRejectionToast from '@components/DrinkingSessionWindow/SessionOpRejectionToast';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import MenuItem from '@components/MenuItem';
import {PressableWithFeedback} from '@components/Pressable';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import SendFriendRequestButton from '@components/Search/SendFriendRequestButton';
import Section from '@components/Section';
import SessionMemberActions from '@components/SharedSession/SessionMemberActions';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Switch from '@components/Switch';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {isPendingRemoval} from '@libs/SharedSessionRights';
import {
  getActiveMembers,
  isSessionAdmin,
  mayInviteToSession,
} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import variables from '@styles/variables';
import {setMembersCanInvite} from '@userActions/SharedSessionOps';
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

  /** Open what the host can do about the person. Absent for anyone else. */
  onOpenActions?: (userID: UserID) => void;
};

/**
 * One person in the session: their face (the host's with a crown), their name,
 * and what they are there (the host, "You"). Someone the user isn't friends
 * with yet has the friend request button the search shows, with its pending
 * states. The host has a menu on everyone else. Someone they have just removed
 * stays in the list, dimmed, until the server has confirmed it.
 */
function MemberRow({
  userID,
  sharedSession,
  currentUserID,
  description,
  onOpenActions,
}: MemberRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const profile = sharedSession.member_profiles?.[userID];
  const isSelf = userID === currentUserID;
  const isFriend = !!userData?.friends?.[userID];
  const isBeingRemoved = isPendingRemoval(sharedSession, userID);
  const name = profile?.display_name ?? translate('common.unknown');
  const line = isBeingRemoved
    ? translate('sharedSessionAdmin.removing')
    : description;

  return (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.pv2,
        styles.gap3,
        isBeingRemoved && styles.opacitySemiTransparent,
      ]}
      testID={`session-member-${userID}`}>
      <SessionMemberAvatar
        photoUrl={profile?.photo_url}
        isHost={isSessionAdmin(sharedSession, userID)}
        place="list"
      />
      <View style={styles.flex1}>
        <Text style={[styles.textNormal, styles.textStrong]} numberOfLines={2}>
          {name}
        </Text>
        {line ? (
          <Text
            style={styles.textLabelSupporting}
            numberOfLines={2}
            testID={`session-member-role-${userID}`}>
            {line}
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
      {onOpenActions && !isSelf && !isBeingRemoved ? (
        <PressableWithFeedback
          accessibilityLabel={translate('sharedSessionAdmin.memberOptions', {
            displayName: name,
          })}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => onOpenActions(userID)}
          style={[styles.touchableButtonImage, styles.sessionMemberMenuButton]}
          testID={`session-member-menu-${userID}`}>
          <Icon
            src={KirokuIcons.ThreeDots}
            fill={theme.icon}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
          />
        </PressableWithFeedback>
      ) : null}
    </View>
  );
}

/**
 * Who is in a shared session (RFC §4.4, §7): everyone in it now, the host
 * first, and below them the people invited who haven't answered yet. From
 * here the user befriends someone they met at the table, and, when they may
 * invite, invites more people. The host also manages the session's people here:
 * removes someone, hands the session on, and says who may invite.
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
  const isFocused = useIsFocused();
  const {canManageMembers, formerStatus} = useSharedSessionAccess(
    sessionId,
    undefined,
  );
  useOpenSharedSession(sessionId, !formerStatus);
  const [managedID, setManagedID] = useState<UserID>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);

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

  const openActions = (userID: UserID) => {
    setManagedID(userID);
    setIsMenuVisible(true);
  };
  const onOpenActions = canManageMembers ? openActions : undefined;
  const managedStatus = managedID
    ? sharedSession?.members?.[managedID]?.status
    : undefined;
  const canManagePerson =
    canManageMembers &&
    (managedStatus === CONST.SESSION.MEMBER_STATUS.ACTIVE ||
      managedStatus === CONST.SESSION.MEMBER_STATUS.INVITED);
  if (isMenuVisible && !canManagePerson) {
    setIsMenuVisible(false);
  }

  const renderBody = () => {
    if (formerStatus) {
      return (
        <View
          style={[styles.flex1, styles.justifyContentCenter, styles.p5]}
          testID="session-members-former">
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('sharedSessionAdmin.notInSession')}
          </Text>
        </View>
      );
    }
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
              onOpenActions={onOpenActions}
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
                onOpenActions={onOpenActions}
              />
            ))}
          </Section>
        ) : null}
        {canManageMembers ? (
          <Section
            title={translate('sharedSessionAdmin.inviting')}
            titleStyles={styles.sectionTitleSimple}
            childrenStyles={styles.pt2}>
            <MenuItem
              wrapperStyle={[styles.ph0, styles.pv1]}
              title={translate('sharedSessionAdmin.membersCanInvite')}
              titleStyle={styles.plainSectionTitle}
              description={translate(
                'sharedSessionAdmin.membersCanInviteDescription',
              )}
              numberOfLinesDescription={3}
              disabled
              shouldGreyOutWhenDisabled={false}
              isPaneMenu
              shouldShowRightComponent
              rightComponent={
                <Switch
                  accessibilityLabel={translate(
                    'sharedSessionAdmin.membersCanInvite',
                  )}
                  isOn={sharedSession.members_can_invite !== false}
                  onToggle={value => setMembersCanInvite(sessionId, value)}
                />
              }
            />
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
      <SessionOpRejectionToast
        sessionId={sessionId}
        sharedSession={sharedSession}
        isVisible={isFocused}
      />
      {renderBody()}
      {sharedSession?.members && managedID ? (
        <SessionMemberActions
          sessionId={sessionId}
          sharedSession={sharedSession}
          userID={managedID}
          canManage={canManagePerson}
          isMenuVisible={isMenuVisible}
          onMenuClose={() => setIsMenuVisible(false)}
        />
      ) : null}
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
