import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import GroupTile from '@components/Groups/GroupTile';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import InviteAppDownloadButtons from '@components/Social/InviteAppDownloadButtons';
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
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import {joinGroup, respondToGroupInvite} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {GroupID, GroupPreview} from '@src/types/onyx';

type JoinGroupScreenProps =
  | StackScreenProps<PublicScreensParamList, typeof SCREENS.GROUP_JOIN>
  | StackScreenProps<AuthScreensParamList, typeof SCREENS.GROUP_INVITED>;

/** The group's page over the tabs, so that going back doesn't lead here. */
function openGroup(groupID: GroupID) {
  Navigation.resetToHome();
  Navigation.navigate(ROUTES.GROUP.getRoute(groupID));
}

const goBackSignedIn = () => Navigation.goBack(ROUTES.HOME);
const goBackSignedOut = () => Navigation.goBack();

type DeadEndProps = {
  title: string;
  text: string;
  testID: string;
};

/** Why there's nothing to join here. */
function DeadEnd({title, text, testID}: DeadEndProps) {
  const styles = useThemeStyles();
  return (
    <View style={[styles.w100, styles.alignItemsCenter]} testID={testID}>
      <Text
        accessibilityRole="header"
        style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
        {title}
      </Text>
      <Text style={[styles.textNormal, styles.textAlignCenter]}>{text}</Text>
    </View>
  );
}

/**
 * A link or an invite that leads nowhere. There are several reasons, and the
 * answer is one and the same (docs/groups.md, 4.5).
 */
function Gone({isInvite}: {isInvite: boolean}) {
  const {translate} = useLocalize();
  return (
    <DeadEnd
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
  isInvite,
}: {
  state: GroupPreviewState;
  isInvite: boolean;
}) {
  const {errorKind, isOffline, retry} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  if (errorKind === 'not_found') {
    return <Gone isInvite={isInvite} />;
  }
  if (isOffline || errorKind) {
    const canRetry = !isOffline && errorKind !== 'offline';
    return (
      <View style={styles.w100} testID="group-join-failed">
        <Text style={[styles.textNormal, styles.textAlignCenter]}>
          {translate(
            canRetry
              ? getGroupErrorTextPath(
                  errorKind ?? 'unknown',
                  'groups.join.couldNotLoad',
                )
              : 'groups.error.offline',
          )}
        </Text>
        {canRetry ? (
          <View style={styles.mt5}>
            <Button
              large
              text={translate('groups.tryAgain')}
              onPress={retry}
              testID="group-join-retry"
            />
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={translate('groups.loading')}
      testID="group-join-loading">
      <FlexibleLoadingIndicator />
    </View>
  );
}

type GroupIntroProps = {
  preview: GroupPreview;
  title: string;

  /** What's said about the group under its name */
  lines?: string[];
};

/** The group somebody is about to join: its picture, the question, the facts. */
function GroupIntro({preview, title, lines = []}: GroupIntroProps) {
  const styles = useThemeStyles();
  return (
    <View style={[styles.w100, styles.alignItemsCenter]}>
      <GroupTile icon={preview.icon} name={preview.name} size={72} />
      <Text
        accessibilityRole="header"
        style={[styles.headerText, styles.textAlignCenter, styles.mt4]}
        testID="group-join-title">
        {title}
      </Text>
      {lines.map(line => (
        <Text
          key={line}
          style={[styles.textNormal, styles.textAlignCenter, styles.mt3]}>
          {line}
        </Text>
      ))}
    </View>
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
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {groups} = useGroupList();
  const state = useGroupPreview({code, invitedToGroupID, isSignedIn: true});
  const {preview} = state;
  const friendIDs = getPreviewFriendIDs(preview);
  const {profileList, isLoading: areNamesLoading} = useFriendsData(friendIDs);
  const [isJoining, setIsJoining] = useState(false);
  const [joinErrorKind, setJoinErrorKind] = useState<GroupErrorKind>();
  const hasOpenedRef = useRef(false);

  const isInvite = !code && !!invitedToGroupID;
  const memberOfID =
    preview?.group_id ??
    groups.find(({groupID}) => isInvite && groupID === invitedToGroupID)
      ?.groupID;

  // A join of this screen's own opens the group once it's through, even when the
  // list hears of it first.
  useEffect(() => {
    if (!memberOfID || isJoining || hasOpenedRef.current) {
      return;
    }
    hasOpenedRef.current = true;
    openGroup(memberOfID);
  }, [memberOfID, isJoining]);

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
    request
      .then(groupID => {
        hasOpenedRef.current = true;
        openGroup(groupID);
      })
      .catch((error: unknown) => {
        setJoinErrorKind(getGroupErrorKind(error));
        setIsJoining(false);
      });
  };

  const isGone = (!code && !invitedToGroupID) || joinErrorKind === 'not_found';
  if (isGone) {
    return (
      <JoinSessionLayout
        testID={JoinGroupScreen.displayName}
        title={translate('groups.screenTitle')}
        onBack={goBackSignedIn}>
        <Gone isInvite={isInvite} />
      </JoinSessionLayout>
    );
  }

  // The names come a moment after the group. One loading state covers both, so
  // the text doesn't grow under the user's eyes.
  if (!preview || !!memberOfID || areNamesLoading) {
    return (
      <JoinSessionLayout
        testID={JoinGroupScreen.displayName}
        title={translate('groups.screenTitle')}
        onBack={goBackSignedIn}>
        <PreviewStatus
          state={
            preview || memberOfID
              ? {...state, errorKind: undefined, isOffline: false}
              : state
          }
          isInvite={isInvite}
        />
      </JoinSessionLayout>
    );
  }

  const memberCount = preview.member_count ?? 0;
  const isFull =
    joinErrorKind === 'full' || memberCount >= CONST.GROUP.MAX_MEMBERS;
  if (isFull) {
    return (
      <JoinSessionLayout
        testID={JoinGroupScreen.displayName}
        title={translate('groups.screenTitle')}
        onBack={goBackSignedIn}>
        <View style={styles.w100} testID="group-join-full">
          <GroupIntro
            preview={preview}
            title={translate('groups.join.fullTitle')}
            lines={[preview.name, translate('groups.join.full')]}
          />
        </View>
      </JoinSessionLayout>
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
    <JoinSessionLayout
      testID={JoinGroupScreen.displayName}
      title={translate('groups.screenTitle')}
      onBack={goBackSignedIn}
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
      <GroupIntro
        preview={preview}
        title={translate('groups.join.title', {groupName: preview.name})}
        lines={[people, translate('groups.join.whatOthersSee')].filter(
          line => line !== '',
        )}
      />
    </JoinSessionLayout>
  );
}

/**
 * The link opened signed out: the group's name and picture, no more, and the way
 * in. The link is kept through sign-up. On web the store buttons offer the app.
 */
function SignedOutJoin({code}: Pick<JoinProps, 'code'>) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const state = useGroupPreview({code, isSignedIn: false});
  const {preview} = state;

  const renderBody = () => {
    if (!code) {
      return <Gone isInvite={false} />;
    }
    if (!preview) {
      return <PreviewStatus state={state} isInvite={false} />;
    }
    return (
      <>
        <GroupIntro
          preview={preview}
          title={translate('groups.join.title', {groupName: preview.name})}
        />
        <View style={[styles.w100, styles.mt5]}>
          <Button
            success
            large
            text={translate('groups.join.signInToJoin')}
            onPress={() => Navigation.navigate(ROUTES.AUTH)}
            testID="group-join-sign-in"
          />
        </View>
        <Text
          style={[styles.groupRowDetail, styles.textAlignCenter, styles.mt3]}>
          {translate('groups.join.signInHint')}
        </Text>
        <InviteAppDownloadButtons />
      </>
    );
  };

  return (
    <JoinSessionLayout
      testID={JoinGroupScreen.displayName}
      title={translate('groups.screenTitle')}
      onBack={goBackSignedOut}>
      {renderBody()}
    </JoinSessionLayout>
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
      <JoinSessionLayout
        testID={JoinGroupScreen.displayName}
        title={translate('groups.screenTitle')}
        onBack={isSignedIn ? goBackSignedIn : goBackSignedOut}>
        <DeadEnd
          title={translate('groups.unavailableTitle')}
          text={translate('groups.unavailable')}
          testID="group-join-unavailable"
        />
      </JoinSessionLayout>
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
