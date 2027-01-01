import {startOfMonth} from 'date-fns';
import {View} from 'react-native';
import type {DateData} from 'react-native-calendars';
import {useFirebase} from '@context/global/FirebaseContext';
import MonthlyOverviewCard, {
  MonthlyOverviewCardSkeleton,
} from '@components/Items/MonthlyOverviewCard';
import ProfileOverview from '@components/Social/ProfileOverview';
import {useIsFocused} from '@react-navigation/native';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import * as App from '@userActions/App';
import * as Profile from '@userActions/Profile';
import {dateToDateData, objKeys} from '@libs/DataHandling';
import {
  getCalendarPosition,
  getVisibleDay,
  selectCalendarVisibleSource,
} from '@libs/SessionsCalendarUtils';
import SessionsCalendar from '@components/SessionsCalendar';
import SessionsCalendarCompactSkeleton from '@components/SessionsCalendar/SessionsCalendarCompactSkeleton';
import {getCommonFriendsCount} from '@libs/FriendUtils';
import {isBlocked} from '@libs/BlockUtils';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Icon from '@components/Icon';
import type {StackScreenProps} from '@react-navigation/stack';
import type {ProfileNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import useFriendProfile from '@hooks/useFriendProfile';
import useFriendPreferences from '@hooks/useFriendPreferences';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import useUserMonthlyStats from '@hooks/useUserMonthlyStats';
import ScreenWrapper from '@components/ScreenWrapper';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import useLocalize from '@hooks/useLocalize';
import useReadyAfterScreenTransition from '@hooks/useReadyAfterScreenTransition';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import useThemeStyles from '@hooks/useThemeStyles';
import Button from '@components/Button';
import ManageFriendPopover from '@components/ManageFriendPopover';
import AddFriendButton from '@components/Social/AddFriendButton';
import FriendRequestAnswer from '@components/Social/FriendRequestAnswer';
import FriendPrivacyStatus from '@components/Social/FriendPrivacyStatus';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useNetwork from '@hooks/useNetwork';
import useToday from '@hooks/useToday';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useTheme from '@hooks/useTheme';
import {PressableWithoutFeedback} from '@components/Pressable';
import ProfileSessionFeed from '@components/SessionFeed/ProfileSessionFeed';
import CONST from '@src/CONST';

type ProfileScreenProps = StackScreenProps<
  ProfileNavigatorParamList,
  typeof SCREENS.PROFILE.ROOT
>;

function ProfileScreen({route}: ProfileScreenProps) {
  const {auth} = useFirebase();
  const {userID} = route.params;
  const user = auth.currentUser;
  const isSelf = user?.uid === userID;
  // Friend data now comes from the kiroku-api (privacy-enforced) instead of
  // direct Firebase reads: profile + friends via `useFriendProfile`, rendering
  // preferences via `useFriendPreferences`, and the windowed sessions via
  // `useDrinkingSessionsFetch`.
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {isOffline} = useNetwork();
  // With the feed on, the person's sessions follow the calendar as its cards
  // (docs/session-feed.md, 10). Switched off remotely, the profile is as it was.
  const isFeedOn = useFeatureFlag('SESSION_FEED');
  const {userData, isLoading: isProfileFetchLoading} = useFriendProfile(userID);
  const {
    preferences,
    isLoading: isPrefsLoading,
    readStatus: prefsReadStatus,
    retry: retryPreferences,
  } = useFriendPreferences(userID);
  // Own sessions come off the app/open snapshot in Onyx, which is windowed
  // (see `SessionWindow`); the same month-window fetch that serves a friend's
  // profile widens them on demand, skipping windows the snapshot covered.
  const currentUserSessions = useCurrentUserDrinkingSessions();
  const {
    data: friendSessionData,
    isLoading: isFriendSessionsLoading,
    isFetchingOlderMonths,
    readStatus: sessionsReadStatus,
    retry: retrySessions,
  } = useDrinkingSessionsFetch(userID);
  const drinkingSessionData = isSelf ? currentUserSessions : friendSessionData;
  const isSessionsLoading = isSelf
    ? currentUserSessions === undefined
    : isFriendSessionsLoading;
  const isLoading =
    isProfileFetchLoading || isPrefsLoading || isSessionsLoading;
  // Defer the (heavy) calendar mount until after the navigation slide. The
  // compact `<SessionsCalendar>` runs `useLazyMarkedDates`' synchronous
  // indexing on first render, which otherwise blocks the push slide-in.
  const {isReady: didScreenTransitionEnd, onEntryTransitionEnd} =
    useReadyAfterScreenTransition();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  // The locally-navigated month, tagged with the user it was navigated for. The
  // tag lets the derivation below fall back to today when the viewed user
  // changes (the reused-instance edge) without an effect — `setState` in an
  // effect trips `react-hooks/set-state-in-effect`, and a render-phase reset
  // would read a ref during render (rejected by the React Compiler).
  const [localVisible, setLocalVisible] = useState<{
    userID: UserID;
    position: DateString | 'current';
  }>({userID, position: 'current'});
  const thisMonth = startOfMonth(useToday()).getTime();
  const [lastViewedByUser] = useOnyx(ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE);
  // This user's OWN last-viewed day (narrow primitive so the memo below only
  // re-runs when THIS user's entry changes, not on any other user's).
  const lastViewedForUser = lastViewedByUser?.[userID];
  // The calendar's visible month: the viewed user's last-scrolled day from an
  // enlarged calendar when present, otherwise the locally-navigated month,
  // otherwise today. Derived (not synced via an effect) so it's already correct
  // on the first render after the modal dismisses — the profile updates while
  // still hidden underneath, so the user never sees the month flip.
  //
  // `NVP_LAST_VIEWED_CALENDAR_DATE` is keyed PER VIEWED USER, so this restores a
  // friend's last position the same way it does the signed-in user's, while one
  // user's entry can never leak onto another's calendar (Rule 2 — structural,
  // since we only ever read `[userID]`). The whole map is cleared on app launch,
  // so a user viewed for the first time this session opens on today. The local
  // month only applies while it still belongs to the user on screen; on a user
  // change it's stale, so we fall back to today (reused instance, friend A → B).
  // Left on the current month, the calendar moves on when that month ends.
  const visibleDateData = useMemo(() => {
    const source = selectCalendarVisibleSource({
      hasLastViewed: !!lastViewedForUser,
      localBelongsToViewedUser: localVisible.userID === userID,
    });
    if (source === 'lastViewed' && lastViewedForUser) {
      return dateToDateData(getVisibleDay(lastViewedForUser, thisMonth));
    }
    if (source === 'local') {
      return dateToDateData(getVisibleDay(localVisible.position, thisMonth));
    }
    return dateToDateData(new Date(thisMonth));
  }, [
    lastViewedForUser,
    localVisible.position,
    localVisible.userID,
    thisMonth,
    userID,
  ]);
  // While this profile sits blurred under the viewed user's enlarged calendar,
  // that screen rewrites the user's last-viewed slot each time its scroll comes
  // to rest. On native the screen underneath a root-stack modal is not frozen,
  // so each write would re-render the hidden compact calendar and rebuild the
  // month stats mid-scroll. Hold the last focused month until the profile is
  // focused again; the live derivation takes over in that same render, so the
  // user never sees the month flip (mirrors `HomeScreen`).
  const isFocused = useIsFocused();
  const [heldVisibleDate, setHeldVisibleDate] =
    useState<DateData>(visibleDateData);
  if (isFocused && heldVisibleDate !== visibleDateData) {
    setHeldVisibleDate(visibleDateData);
  }
  const calendarVisibleDate = isFocused ? visibleDateData : heldVisibleDate;

  // Manual month navigation overrides the restored scroll position. Re-tag with
  // the current user so the derivation keeps using it for this visit, and clear
  // ONLY this user's own per-user slot (never another user's; Rule 2).
  const onDateChange = useCallback(
    (date: DateData) => {
      setLocalVisible({
        userID,
        position: getCalendarPosition(new Date(date.timestamp)),
      });
      App.clearLastViewedCalendarDate(userID);
    },
    [userID],
  );
  const profileStats = useUserMonthlyStats({
    userID,
    visibleDate: calendarVisibleDate,
    drinkingSessionData,
    preferences,
    isLoading: isSessionsLoading || isPrefsLoading,
  });
  const [manageFriendModalVisible, setManageFriendModalVisible] =
    useState(false);
  const profileData = userData?.profile;
  const friends = userData?.friends;
  // They want to be friends, and the signed-in user hasn't answered.
  const isRequestWaiting =
    !!user &&
    userDataList?.[user.uid]?.friend_requests?.[userID] ===
      CONST.FRIEND_REQUEST_STATUS.RECEIVED;
  const [askedDuringVisit, setAskedDuringVisit] = useState<string>();
  if (isRequestWaiting && askedDuringVisit !== userID) {
    setAskedDuringVisit(userID);
  }
  // The common-friends count compares the viewed user's friends against the
  // viewer's OWN. On your own profile they're the same list; otherwise read the
  // viewer's own friends back from Onyx (hydrated below via `openFriendList`).
  const selfFriends =
    user && user.uid !== userID ? userDataList?.[user.uid]?.friends : friends;
  const isFriend = !isSelf && !!selfFriends?.[userID];
  // The signed-in user's own outbound block list. Used to (a) exclude blocked
  // users from the common-friends count and (b) hard-gate the profile of a user
  // we've blocked into the empty state even if a stale cache still holds their
  // data (the server denies block-gated reads, but a cached entry may linger).
  const myBlocked = user ? userDataList?.[user.uid]?.blocked : undefined;
  const isViewingBlockedUser = !isSelf && isBlocked(myBlocked, userID);
  // Counted in render, so the row and the friendship always change together.
  const friendCount = objKeys(friends).length;
  const commonFriendCount = getCommonFriendsCount(
    objKeys(selfFriends),
    objKeys(friends),
    myBlocked,
  );
  // The row shows on your own profile, on a friend's, and for anybody else when
  // the two of you have common friends. A friend's list has at least the viewer
  // in it, so while it is empty it hasn't loaded and there is no row yet.
  const shouldShowFriendsRow =
    isSelf || commonFriendCount > 0 || (isFriend && friendCount > 0);
  // A friend who hid their drinking data (`hide_from_all` / `hidden_from`)
  // returns a readable profile, but the server evicts their preferences,
  // sessions, and status (#786). That is NOT an unreachable profile: render it
  // with a "private" notice in place of the sessions overview + calendar.
  // Online-gated so an offline read that simply hasn't landed still falls
  // through to the "couldn't load / reconnect" state below. Somebody whose
  // request waits isn't a friend yet, so nothing is missing offline either, and
  // the request can be answered there.
  const hasNoPreferences =
    !isSelf &&
    !isViewingBlockedUser &&
    (!isOffline || isRequestWaiting) &&
    !!profileData &&
    !!userData &&
    !preferences;
  // A friend's sessions can come after their preferences, or not at all. Until
  // they're here nothing is said about them: zeros and an empty calendar would
  // read as a month without a drink.
  const hasNoSessions =
    !isSelf &&
    !isViewingBlockedUser &&
    !!profileData &&
    !!preferences &&
    !drinkingSessionData;
  // A friend is only private when the server says so. Somebody whose request has
  // just been accepted is read again as a friend: until that lands their
  // sessions are loading, and if it fails the profile couldn't be loaded.
  const isPrivateProfile =
    (hasNoPreferences && (!isFriend || prefsReadStatus === 'answered')) ||
    (hasNoSessions && sessionsReadStatus === 'answered');
  const isReadingPreferences =
    hasNoPreferences && isFriend && prefsReadStatus === 'reading';
  const havePreferencesFailed =
    hasNoPreferences && isFriend && prefsReadStatus === 'failed';
  const isReadingSessions = hasNoSessions && sessionsReadStatus === 'reading';
  const haveSessionsFailed = hasNoSessions && sessionsReadStatus === 'failed';
  // Offline there's nothing to press: it's read again on reconnecting.
  const tryAgainButton = isOffline ? null : (
    <View style={styles.mt4}>
      <Button
        text={translate('inviteCode.tryAgain')}
        onPress={() => {
          retryPreferences();
          retrySessions();
        }}
        testID="profile-try-again"
      />
    </View>
  );

  const friendCountLabel = useMemo((): string => {
    return `${translate('profileScreen.commonFriendsLabel', {
      hasCommonFriends: user?.uid !== userID && commonFriendCount > 0,
    })}`;
  }, [translate, user?.uid, userID, commonFriendCount]);

  const friendCountText = useMemo((): string => {
    return `${
      user?.uid !== userID && commonFriendCount > 0
        ? commonFriendCount
        : friendCount
    }`;
  }, [user?.uid, userID, commonFriendCount, friendCount]);

  const onSeeAllFriendsButtonPress = () => {
    const screenRoute =
      user?.uid === userID
        ? ROUTES.SOCIAL
        : ROUTES.PROFILE_FRIENDS_FRIENDS.getRoute(userID);
    Navigation.navigate(screenRoute);
  };

  // Hydrate the viewer's own friends (for the common-friends count) when viewing
  // someone else's profile, via the kiroku-api instead of a direct Firebase read.
  useEffect(() => {
    if (!user || user.uid === userID) {
      return;
    }
    Profile.openFriendList(user.uid);
  }, [user, userID]);

  const headerTitle = translate(
    isFriend ? 'profileScreen.titleNotSelf' : 'profileScreen.title',
  );
  const header = (
    <HeaderWithBackButton
      title={headerTitle}
      onBackButtonPress={Navigation.goBack}
    />
  );

  // A cross-user profile read can't be queued while offline, so a friend whose
  // data isn't already cached resolves with nothing. Keep the screen chrome
  // (ScreenWrapper renders its own OfflineIndicator) and show a graceful
  // loading/empty state rather than the blank dark screen an early `return`
  // produced.
  //
  // Consumption filter (#760): when the signed-in user has blocked this user,
  // skip the loading state entirely and fall straight through to the empty
  // state below, so a stale cache can never flash their sessions/profile.
  if (isLoading && !isViewingBlockedUser) {
    return (
      <ScreenWrapper
        testID={ProfileScreen.displayName}
        onEntryTransitionEnd={onEntryTransitionEnd}>
        {header}
        <View
          style={[
            styles.flex1,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
          ]}>
          <FlexibleLoadingIndicator />
        </View>
      </ScreenWrapper>
    );
  }
  // Full-screen "couldn't load" only when the profile is genuinely unreachable:
  // no profile (deleted, or they blocked us), we blocked them, we're offline
  // without cached preferences to render, or a friend's preferences couldn't be
  // read. A friend who merely hid their data (`isPrivateProfile`) is reachable
  // and online, so it's excluded here and renders below with a private notice
  // instead of a surfaced error.
  if (
    !isPrivateProfile &&
    !isReadingPreferences &&
    (!profileData || !preferences || !userData || isViewingBlockedUser)
  ) {
    return (
      <ScreenWrapper
        testID={ProfileScreen.displayName}
        onEntryTransitionEnd={onEntryTransitionEnd}>
        {header}
        <View
          style={[
            styles.flex1,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            styles.ph5,
          ]}>
          <Text style={[styles.textHeadlineH1, styles.textAlignCenter]}>
            {translate('profileScreen.offlineUnavailableTitle')}
          </Text>
          {!!isOffline && (
            <Text
              style={[
                styles.textNormal,
                styles.textSupporting,
                styles.textAlignCenter,
                styles.mt2,
              ]}>
              {translate('profileScreen.offlineUnavailableMessage')}
            </Text>
          )}
          {!!havePreferencesFailed && tryAgainButton}
          {/* A report sent together with a block can be refused after it. */}
          {isViewingBlockedUser ? (
            <View style={styles.alignSelfStretch}>
              <FriendPrivacyStatus friendId={userID} isFriend={isFriend} />
            </View>
          ) : null}
        </View>
      </ScreenWrapper>
    );
  }

  // The person's calendar is showing, and so may their sessions. The cards wait
  // for the navigation slide, as the calendar does.
  const hasCalendar = !!preferences && !hasNoSessions;
  const canShowSessions = hasCalendar && didScreenTransitionEnd;

  const content = (
    <>
      {user?.uid === userID && (
        <Button
          icon={KirokuIcons.Gear}
          iconFill={StyleUtils.getIconFillColor()}
          style={[styles.editProfileIndicator, styles.bgTransparent]}
          onPress={() => Navigation.navigate(ROUTES.SETTINGS_ACCOUNT)}
        />
      )}
      <ProfileOverview
        userID={userID}
        profileData={profileData} // For live propagation of current user
      />
      {!!shouldShowFriendsRow && (
        <View style={[styles.profileFriendsInfoContainer, styles.borderBottom]}>
          <View style={[styles.flexGrow1, styles.flexRow]}>
            <Text>{friendCountLabel}</Text>
            <Text style={styles.ml2}>{friendCountText}</Text>
          </View>
          <Button
            text={translate(
              isSelf || isFriend
                ? 'profileScreen.seeAllFriends'
                : 'profileScreen.seeCommonFriends',
            )}
            style={[styles.bgTransparent, styles.p0]}
            textStyles={styles.link}
            onPress={onSeeAllFriendsButtonPress}
          />
        </View>
      )}
      <View style={styles.ph2}>
        {/* What moves up under the finger once it's answered is the private
              notice, and that can't be pressed. "Add friend" could be, and would
              ask somebody who was only just declined. So where a request was
              waiting it stays away for the rest of the visit. */}
        {!isSelf && <FriendRequestAnswer userID={userID} />}
        {!isSelf && askedDuringVisit !== userID && !!profileData && (
          <AddFriendButton userID={userID} name={profileData.display_name} />
        )}
        {!!(isReadingPreferences || isReadingSessions) && (
          <>
            <MonthlyOverviewCardSkeleton />
            <SessionsCalendarCompactSkeleton />
          </>
        )}
        {!!haveSessionsFailed && (
          <View style={[styles.alignItemsCenter, styles.ph5, styles.mt5]}>
            <Text style={[styles.textHeadlineH1, styles.textAlignCenter]}>
              {translate('profileScreen.sessionsUnavailableTitle')}
            </Text>
            {tryAgainButton}
          </View>
        )}
        {!!hasCalendar && (
          <>
            {didScreenTransitionEnd ? (
              <MonthlyOverviewCard
                stats={profileStats}
                showWeeklyUnits={false}
                showMonthComparison
                interactive={isSelf}
                showArrow={isSelf}
              />
            ) : (
              <MonthlyOverviewCardSkeleton />
            )}
            {didScreenTransitionEnd ? (
              <SessionsCalendar
                userID={userID}
                visibleDate={calendarVisibleDate}
                onDateChange={onDateChange}
                drinkingSessionData={drinkingSessionData}
                preferences={preferences}
                isFetchingOlderMonths={isFetchingOlderMonths}
              />
            ) : (
              <SessionsCalendarCompactSkeleton />
            )}
          </>
        )}
        {!!isPrivateProfile && (
          <View
            style={[
              styles.alignItemsCenter,
              styles.justifyContentCenter,
              styles.ph5,
              styles.mt5,
            ]}>
            <Icon
              src={KirokuIcons.Lock}
              fill={StyleUtils.getIconFillColor()}
              medium
            />
            <Text
              style={[
                styles.textHeadlineH1,
                styles.textAlignCenter,
                styles.mt2,
              ]}>
              {translate('profileScreen.privateTitle')}
            </Text>
            <Text
              style={[
                styles.textNormal,
                styles.textSupporting,
                styles.textAlignCenter,
                styles.mt2,
              ]}>
              {translate('profileScreen.privateMessage')}
            </Text>
          </View>
        )}
      </View>
      {!isSelf && <FriendPrivacyStatus friendId={userID} isFriend={isFriend} />}
    </>
  );

  return (
    <ScreenWrapper
      testID={ProfileScreen.displayName}
      onEntryTransitionEnd={onEntryTransitionEnd}>
      {isFeedOn ? (
        <>
          {/* Under a list that pages nobody gets to its end, so "Manage"
              is up here. */}
          <HeaderWithBackButton
            title={headerTitle}
            onBackButtonPress={Navigation.goBack}
            customRightButton={
              !isSelf && (
                <PressableWithoutFeedback
                  accessibilityLabel={translate('common.manage')}
                  accessibilityRole={CONST.ROLE.BUTTON}
                  onPress={() => setManageFriendModalVisible(true)}
                  style={styles.iconTouchTarget}
                  testID="profile-manage">
                  <Icon src={KirokuIcons.ThreeDots} fill={theme.heading} />
                </PressableWithoutFeedback>
              )
            }
          />
          <ProfileSessionFeed
            key={userID}
            userID={userID}
            isOwn={isSelf}
            header={content}
            isReady={canShowSessions}
            profile={profileData}
            preferences={preferences}
          />
        </>
      ) : (
        <>
          {header}
          <ScrollView
            style={[styles.flexGrow1, styles.mnw100]}
            showsVerticalScrollIndicator={false}>
            {content}
            <View style={[styles.flexRow, styles.justifyContentEnd]}>
              {user?.uid !== userID && (
                <Button
                  text={translate('common.manage')}
                  style={styles.m2}
                  onPress={() => setManageFriendModalVisible(true)}
                />
              )}
            </View>
          </ScrollView>
        </>
      )}
      <ManageFriendPopover
        isVisible={manageFriendModalVisible}
        onClose={() => setManageFriendModalVisible(false)}
        friendId={userID}
        isFriend={isFriend}
      />
    </ScreenWrapper>
  );
}

ProfileScreen.displayName = 'Profile Screen';
export default ProfileScreen;
