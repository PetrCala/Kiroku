import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import {View} from 'react-native';
import showAlert from '@components/Alert';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
import FlatList from '@components/FlatList';
import GroupNotice from '@components/Groups/GroupNotice';
import GroupUnavailable from '@components/Groups/GroupUnavailable';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import FriendPickerRow from '@components/Social/FriendPickerRow';
import UserOverviewSkeleton from '@components/Social/UserOverviewSkeleton';
import Text from '@components/Text';
import useGroup from '@hooks/useGroup';
import type {GroupState} from '@hooks/useGroup';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useGroupSessionStart from '@hooks/useGroupSessionStart';
import type {GroupSessionStart} from '@hooks/useGroupSessionStart';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getNameComparator} from '@libs/GroupUtils';
import type {GroupStartKind} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import type {TranslationPaths} from '@src/languages/types';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type GroupStartSessionScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.START_SESSION
>;

const SUBMIT_TEXT_PATHS: Record<GroupStartKind, TranslationPaths> = {
  start: 'groups.start.start',
  bring: 'groups.start.bringIn',
  open: 'groups.page.openYours',
};

/** Placeholder rows while the group loads. */
const SKELETON_ROWS = ['first', 'second', 'third'];

/** What the sheet says, as it was when its button was tapped. */
type SheetContent = Pick<
  GroupSessionStart,
  'kind' | 'friendIDs' | 'isPrivate' | 'leaveNotice'
>;

type GroupStartSessionSheetProps = {
  groupID: GroupID;
  state: GroupState;
};

/**
 * Who's coming, and the button (docs/groups.md, 4.8). The button never waits for
 * the group: without it, or without a connection, there's nobody to tick and the
 * session starts all the same. Only bringing the group into a session that's on
 * needs the server.
 */
function GroupStartSessionSheet({groupID, state}: GroupStartSessionSheetProps) {
  const {status, group, isOffline} = state;
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const start = useGroupSessionStart(groupID);
  const isStillInFront = useIsStillInFront();
  const {isReady, errorKind, submit} = start;
  // Everybody is ticked until they're unticked, so a friend who shows up while
  // the sheet is open is as well.
  const [untickedIDs, setUntickedIDs] = useState<UserID[]>([]);
  // The session is on before the sheet has closed, which makes the button's kind
  // another one. The sheet stays as it was until it's gone.
  const [sent, setSent] = useState<SheetContent>();
  const {kind, friendIDs, isPrivate, leaveNotice} = sent ?? start;

  const compareNames = getNameComparator(preferredLocale);
  const getProfile = (friendID: UserID) => group?.member_profiles?.[friendID];
  const shownIDs = [...friendIDs].sort((a, b) =>
    compareNames(getProfile(a)?.display_name, getProfile(b)?.display_name),
  );
  const tickedIDs = shownIDs.filter(
    friendID => !untickedIDs.includes(friendID),
  );
  const isOpenKind = kind === 'open';

  const toggle = (friendID: UserID) =>
    setUntickedIDs(current =>
      current.includes(friendID)
        ? current.filter(id => id !== friendID)
        : [...current, friendID],
    );

  const onSubmit = () => {
    if (sent) {
      return;
    }
    // As on Home: a session can't go on top of ones that were never loaded.
    if (kind === 'start' && !isReady) {
      showAlert(
        translate('startSession.unavailableTitle'),
        translate('startSession.unavailableMessage'),
      );
      return;
    }
    setSent({kind, friendIDs, isPrivate, leaveNotice});
    submit(tickedIDs).then(result => {
      if (result === 'failed') {
        setSent(undefined);
        return;
      }
      if (result === 'started' || result === 'opened') {
        // The live session is on screen by now, or on Home if the user left.
        return;
      }
      if (result === 'not_invited') {
        showAlert(
          translate('groups.start.notReachedTitle'),
          translate('groups.start.someNotInvited'),
        );
      }
      if (!isStillInFront()) {
        setSent(undefined);
        return;
      }
      Navigation.goBack(ROUTES.GROUP.getRoute(groupID));
    });
  };

  const renderItem = ({item: friendID}: ListRenderItemInfo<UserID>) => {
    const profile = getProfile(friendID);
    const displayName = profile?.display_name ?? translate('groups.someone');
    return (
      <FriendPickerRow
        userID={friendID}
        profile={{
          display_name: displayName,
          photo_url: profile?.photo_url ?? '',
        }}
        isSelected={tickedIDs.includes(friendID)}
        selectLabel={translate('groups.start.select', {displayName})}
        onToggle={toggle}
        testIDPrefix="group-start-friend"
      />
    );
  };

  const renderNobody = () => {
    if (isOpenKind) {
      return null;
    }
    if (status === 'loading') {
      return (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={translate('common.loading')}
          testID="group-start-loading">
          {SKELETON_ROWS.map(row => (
            <UserOverviewSkeleton key={row} />
          ))}
        </View>
      );
    }
    return (
      <GroupNotice
        text={translate(
          status === 'failed'
            ? 'groups.couldNotLoadTitle'
            : 'groups.start.noFriends',
        )}
        testID={
          status === 'failed' ? 'group-start-failed' : 'group-start-no-friends'
        }
      />
    );
  };

  return (
    <>
      <FlatList
        data={isOpenKind ? [] : shownIDs}
        renderItem={renderItem}
        keyExtractor={friendID => friendID}
        // Which rows are ticked isn't in `data`.
        extraData={tickedIDs}
        contentContainerStyle={styles.pt1}
        style={styles.flex1}
        ListEmptyComponent={renderNobody()}
        testID="group-start-friends"
      />
      <FixedFooter style={[styles.pt3, styles.gap2]}>
        {!isOpenKind && (
          <Text style={styles.mutedTextLabel} testID="group-start-note">
            {translate('groups.start.note')}
          </Text>
        )}
        {!isOpenKind && isPrivate ? (
          <Text style={styles.textLabel} testID="group-start-private">
            {translate(
              kind === 'bring'
                ? 'groups.start.privateSession'
                : 'groups.start.privateByDefault',
            )}
          </Text>
        ) : null}
        {!!leaveNotice && (
          <Text
            accessibilityLiveRegion="polite"
            style={styles.textLabel}
            testID="group-start-leave">
            {leaveNotice}
          </Text>
        )}
        {!!errorKind && !sent && (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.textLabel, styles.textDanger]}
            testID="group-start-error">
            {translate(getGroupErrorTextPath(errorKind))}
          </Text>
        )}
        <Button
          success
          large
          text={translate(SUBMIT_TEXT_PATHS[kind])}
          onPress={onSubmit}
          isLoading={!!sent}
          isDisabled={kind === 'bring' && isOffline}
          style={styles.mt1}
          testID="group-start-submit"
        />
      </FixedFooter>
    </>
  );
}

GroupStartSessionSheet.displayName = 'GroupStartSessionSheet';

/** The sheet that starts a session with a group (docs/groups.md, 4.8). */
function GroupStartSessionScreen({route}: GroupStartSessionScreenProps) {
  const groupID = route?.params?.groupID;
  const {translate} = useLocalize();
  const isEnabled = useGroupSessionsEnabled();
  const state = useGroup(groupID);
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupStartSessionScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.start.title')}
        onBackButtonPress={() =>
          Navigation.goBack(ROUTES.GROUP.getRoute(groupID))
        }
      />
      {state.status === 'gone' ? (
        <GroupUnavailable state={state} />
      ) : (
        <GroupStartSessionSheet key={groupID} groupID={groupID} state={state} />
      )}
    </ScreenWrapper>
  );
}

GroupStartSessionScreen.displayName = 'GroupStartSessionScreen';

export default GroupStartSessionScreen;
