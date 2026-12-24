import {useIsFocused} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import GroupJoinFrame from '@components/Groups/GroupJoinFrame';
import GroupQuietLink from '@components/Groups/GroupQuietLink';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import InviteAppDownloadButtons from '@components/Social/InviteAppDownloadButtons';
import StackedAvatars from '@components/StackedAvatars';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useFriendsData from '@hooks/useFriendsData';
import useGroupLinkStash from '@hooks/useGroupLinkStash';
import useGroupList from '@hooks/useGroupList';
import useGroupPreview from '@hooks/useGroupPreview';
import type {GroupPreviewState} from '@hooks/useGroupPreview';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {
  getPreviewFriendIDs,
  normalizeGroupCode,
  summarizePeople,
} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {
  AuthScreensParamList,
  PublicScreensParamList,
} from '@libs/Navigation/types';
import variables from '@styles/variables';
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import {joinGroup, respondToGroupInvite} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {GroupID} from '@src/types/onyx';
import type IconAsset from '@src/types/utils/IconAsset';

type JoinGroupScreenProps =
  | StackScreenProps<PublicScreensParamList, typeof SCREENS.GROUP_JOIN>
  | StackScreenProps<AuthScreensParamList, typeof SCREENS.GROUP_INVITED>;

/**
 * The group's page over the tab the user came from, so that going back leads
 * there and not here.
 */
function openGroup(groupID: GroupID) {
  Navigation.popToTabs();
  Navigation.navigate(ROUTES.GROUP.getRoute(groupID));
}

const goBackSignedIn = () => Navigation.goBack(ROUTES.HOME);
const goBackSignedOut = () => Navigation.goBack();

/** The photos over the line that names them. That line has the number. */
const MAX_PHOTOS = 5;
const PHOTO_OVERLAP = 10;

type DeadEndProps = {
  onBack: () => void;
  icon: IconAsset;
  title: string;
  text: string;
  testID: string;
  footer?: ReactNode;
};

/** Why there's nothing to join here. */
function DeadEnd({onBack, icon, title, text, testID, footer}: DeadEndProps) {
  const styles = useThemeStyles();
  return (
    <GroupJoinFrame
      screenTestID={JoinGroupScreen.displayName}
      onBack={onBack}
      icon={icon}
      title={title}
      testID={testID}
      footer={footer}>
      <Text style={styles.groupJoinText}>{text}</Text>
    </GroupJoinFrame>
  );
}

type StateProps = {
  onBack: () => void;
  isInvite: boolean;
};

/**
 * A link or an invite that leads nowhere. There are several reasons, and the
 * answer is one and the same (docs/groups.md, 4.5).
 */
function Gone({onBack, isInvite}: StateProps) {
  const {translate} = useLocalize();
  return (
    <DeadEnd
      onBack={onBack}
      icon={isInvite ? KirokuIcons.Users : KirokuIcons.Link}
      title={translate(
        isInvite ? 'groups.join.inviteGoneTitle' : 'groups.join.goneTitle',
      )}
      text={translate(isInvite ? 'groups.join.inviteGone' : 'groups.join.gone')}
      testID="group-join-gone"
    />
  );
}

/** What the screen shows until there's a preview. */
function PreviewStatus({
  state,
  onBack,
  isInvite,
}: StateProps & {state: Omit<GroupPreviewState, 'preview'>}) {
  const {errorKind, isOffline, retry} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  if (errorKind === 'not_found') {
    return <Gone onBack={onBack} isInvite={isInvite} />;
  }
  if (isOffline || errorKind) {
    const canRetry = !isOffline && errorKind !== 'offline';
    return (
      <DeadEnd
        onBack={onBack}
        icon={KirokuIcons.Users}
        title={translate('groups.couldNotLoadTitle')}
        text={translate(
          canRetry
            ? getGroupErrorTextPath(errorKind ?? 'unknown')
            : 'groups.offlineNoData',
        )}
        testID="group-join-failed"
        footer={
          canRetry ? (
            <Button
              large
              text={translate('groups.tryAgain')}
              onPress={retry}
              style={styles.w100}
              testID="group-join-retry"
            />
          ) : undefined
        }
      />
    );
  }
  return (
    <GroupJoinFrame
      screenTestID={JoinGroupScreen.displayName}
      onBack={onBack}
      testID="group-join-loading"
    />
  );
}

type JoinProps = {
  /** The link's code, normalized. `undefined` for an invite or a broken link */
  code: string | undefined;

  /** The group the user is invited to, when an invite led here */
  invitedToGroupID: GroupID | undefined;
};

/**
 * Joining, signed in: what the user is about to join and what the others will
 * see, then the join, which opens the group's page. Somebody who's in it already
 * goes straight there.
 */
function SignedInJoin({code, invitedToGroupID}: JoinProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {groups} = useGroupList();
  const state = useGroupPreview({code, invitedToGroupID, isSignedIn: true});
  const {preview} = state;
  const friendIDs = getPreviewFriendIDs(preview);
  const {profileList, isLoading: areNamesLoading} = useFriendsData(friendIDs);
  const isFocused = useIsFocused();
  const [isJoining, setIsJoining] = useState(false);
  const [joinedID, setJoinedID] = useState<GroupID>();
  const [joinErrorKind, setJoinErrorKind] = useState<GroupErrorKind>();
  const hasOpenedRef = useRef(false);

  const isInvite = !code && !!invitedToGroupID;
  const memberOfID =
    preview?.group_id ??
    groups.find(({groupID}) => isInvite && groupID === invitedToGroupID)
      ?.groupID;

  // A join of this screen's own opens the group once it's through, even when the
  // list hears of it first.
  const groupToOpen = joinedID ?? (isJoining ? undefined : memberOfID);

  // Only while this screen is in front. Opening the group closes everything over
  // the tabs, and the user may have gone on to something else by now. If they
  // come back here, it opens then.
  useEffect(() => {
    if (!groupToOpen || !isFocused || hasOpenedRef.current) {
      return;
    }
    hasOpenedRef.current = true;
    openGroup(groupToOpen);
  }, [groupToOpen, isFocused]);

  const join = () => {
    let request: Promise<GroupID> | undefined;
    if (code) {
      request = joinGroup(code);
    } else if (invitedToGroupID) {
      request = respondToGroupInvite(invitedToGroupID, true).then(
        () => invitedToGroupID,
      );
    }
    if (!request || isJoining) {
      return;
    }
    setIsJoining(true);
    setJoinErrorKind(undefined);
    request.then(setJoinedID).catch((error: unknown) => {
      setJoinErrorKind(getGroupErrorKind(error));
      setIsJoining(false);
    });
  };

  const isGone = (!code && !invitedToGroupID) || joinErrorKind === 'not_found';
  if (isGone) {
    return <Gone onBack={goBackSignedIn} isInvite={isInvite} />;
  }

  // The names come a moment after the group. One loading state covers both, so
  // the text doesn't grow under the user's eyes.
  if (!preview || !!memberOfID || areNamesLoading) {
    return (
      <PreviewStatus
        state={
          preview || memberOfID
            ? {...state, errorKind: undefined, isOffline: false}
            : state
        }
        onBack={goBackSignedIn}
        isInvite={isInvite}
      />
    );
  }

  // A link can come from anywhere, but an invite puts the group's name in front
  // of the user, so there's a way to report it without joining.
  const reportLink =
    isInvite && invitedToGroupID ? (
      <View style={styles.mt3}>
        <GroupQuietLink
          text={translate('groups.join.report')}
          accessibilityLabel={translate('groups.report.title')}
          onPress={() =>
            Navigation.navigate(ROUTES.GROUP_REPORT.getRoute(invitedToGroupID))
          }
          isDisabled={isJoining}
          testID="group-join-report"
        />
      </View>
    ) : null;

  const memberCount = preview.member_count ?? 0;
  const isFull =
    joinErrorKind === 'full' || memberCount >= CONST.GROUP.MAX_MEMBERS;
  if (isFull) {
    return (
      <GroupJoinFrame
        screenTestID={JoinGroupScreen.displayName}
        onBack={goBackSignedIn}
        group={preview}
        title={translate('groups.join.fullTitle')}
        testID="group-join-full">
        <Text style={[styles.groupJoinText, styles.textStrong]}>
          {preview.name}
        </Text>
        <Text style={styles.groupJoinText}>
          {translate('groups.join.full')}
        </Text>
        {reportLink}
      </GroupJoinFrame>
    );
  }

  const friends = summarizePeople(
    friendIDs,
    userID => profileList[userID]?.display_name,
  );
  const people = [
    memberCount > 0
      ? `${translate('groups.peopleCount', {count: memberCount})}.`
      : '',
    friends.names.length > 0
      ? translate('groups.join.friendsInIt', friends)
      : '',
  ]
    .filter(text => text !== '')
    .join(' ');

  // Whatever stops a join is said right above the button.
  const getMessage = (): string | undefined => {
    if (joinErrorKind) {
      return translate(
        getGroupErrorTextPath(joinErrorKind, 'groups.join.couldNotJoin'),
      );
    }
    return isOffline ? translate('groups.error.offline') : undefined;
  };
  const message = getMessage();

  return (
    <GroupJoinFrame
      screenTestID={JoinGroupScreen.displayName}
      onBack={goBackSignedIn}
      group={preview}
      title={translate('groups.join.title', {groupName: preview.name})}
      footerSaysOffline
      footer={
        <View style={styles.w100}>
          {message ? (
            <Text
              accessibilityRole={joinErrorKind ? 'alert' : undefined}
              style={[
                styles.groupRowDetail,
                styles.textAlignCenter,
                styles.mb3,
                !!joinErrorKind && styles.textDanger,
              ]}
              testID="group-join-message">
              {message}
            </Text>
          ) : null}
          <Button
            success
            large
            text={translate('groups.join.join')}
            onPress={join}
            isLoading={isJoining}
            isDisabled={isOffline}
            testID="group-join-button"
          />
          <View style={styles.mt2}>
            <Button
              large
              text={translate('groups.join.notNow')}
              onPress={goBackSignedIn}
              isDisabled={isJoining}
              testID="group-join-not-now"
            />
          </View>
        </View>
      }>
      {friendIDs.length > 0 && (
        <View style={styles.mt5} testID="group-join-friends">
          <StackedAvatars
            avatars={friendIDs.slice(0, MAX_PHOTOS).map(userID => ({
              id: userID,
              photoUrl: profileList[userID]?.photo_url,
            }))}
            size={variables.avatarSizeNormal}
            overlap={PHOTO_OVERLAP}
            ringColor={theme.appBG}
          />
        </View>
      )}
      {people !== '' && <Text style={styles.groupJoinText}>{people}</Text>}
      <Text style={[styles.groupJoinText, styles.textSupporting]}>
        {translate('groups.join.whatOthersSee')}
      </Text>
      {reportLink}
    </GroupJoinFrame>
  );
}

/**
 * The link opened signed out: the group's name and picture, no more, and the way
 * in. The link is kept through sign-up. On web the store buttons offer the app,
 * above the action: on a short screen they scroll and it stays.
 */
function SignedOutJoin({code}: Pick<JoinProps, 'code'>) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const state = useGroupPreview({code, isSignedIn: false});
  const {preview} = state;

  if (!code) {
    return <Gone onBack={goBackSignedOut} isInvite={false} />;
  }
  if (!preview) {
    return (
      <PreviewStatus state={state} onBack={goBackSignedOut} isInvite={false} />
    );
  }
  return (
    <GroupJoinFrame
      screenTestID={JoinGroupScreen.displayName}
      onBack={goBackSignedOut}
      group={preview}
      title={translate('groups.join.title', {groupName: preview.name})}
      footer={
        <View style={styles.w100}>
          <Button
            success
            large
            text={translate('groups.join.signInToJoin')}
            onPress={() => Navigation.navigate(ROUTES.AUTH)}
            testID="group-join-sign-in"
          />
          <Text
            style={[styles.groupRowDetail, styles.textAlignCenter, styles.mt3]}>
            {translate('groups.join.signInHint')}
          </Text>
        </View>
      }>
      <View style={styles.groupJoinEnd}>
        <InviteAppDownloadButtons />
      </View>
    </GroupJoinFrame>
  );
}

/**
 * Joining a group (docs/groups.md, 4.5): where its link leads (`g/<code>`, also
 * what its QR code holds), in both root stacks, and where an invite to it leads
 * (`groups/<id>/invited`), signed in only. Signed out it keeps the link through
 * sign-up. With groups off it says that joining isn't available yet.
 */
function JoinGroupScreen({route}: JoinGroupScreenProps) {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  const {auth} = useFirebase();
  const isSignedIn = !!auth?.currentUser?.uid;
  const code =
    route.params && 'code' in route.params
      ? normalizeGroupCode(route.params.code)
      : undefined;
  const invitedToGroupID =
    route.params && 'groupID' in route.params
      ? route.params.groupID
      : undefined;
  useGroupLinkStash(code, isSignedIn);

  if (!isEnabled) {
    return (
      <DeadEnd
        onBack={isSignedIn ? goBackSignedIn : goBackSignedOut}
        icon={KirokuIcons.Users}
        title={translate('groups.unavailableTitle')}
        text={translate('groups.unavailable')}
        testID="group-join-unavailable"
      />
    );
  }
  // A second link opened over this screen only changes its params, and nothing
  // from the first group may carry over.
  const target = code ?? invitedToGroupID ?? 'none';
  return isSignedIn ? (
    <SignedInJoin
      key={target}
      code={code}
      invitedToGroupID={invitedToGroupID}
    />
  ) : (
    <SignedOutJoin key={target} code={code} />
  );
}

JoinGroupScreen.displayName = 'JoinGroupScreen';

export default JoinGroupScreen;
