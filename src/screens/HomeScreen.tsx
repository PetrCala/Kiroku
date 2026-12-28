import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {startOfMonth} from 'date-fns';
import {View} from 'react-native';
// eslint-disable-next-line no-restricted-imports -- the type of the ref only
import type {ScrollView as RNScrollView} from 'react-native';
import SessionsCalendar from '@components/SessionsCalendar';
import type {DateData} from 'react-native-calendars';
import {dateToDateData} from '@libs/DataHandling';
import {getCalendarPosition, getVisibleDay} from '@libs/SessionsCalendarUtils';
import OfflineIndicator from '@components/OfflineIndicator';
import {syncUserStatus} from '@userActions/User';
import {useFirebase} from '@context/global/FirebaseContext';
import ProfileImage from '@components/ProfileImage';
import {SupporterBadgeForUser} from '@components/SupporterBadge';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import Navigation from '@navigation/Navigation';
import type {StackScreenProps} from '@react-navigation/stack';
import {useFocusEffect, useIsFocused} from '@react-navigation/native';
import type {BottomTabNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';
import MonthlyOverviewCard, {
  MonthlyOverviewCardSkeleton,
} from '@components/Items/MonthlyOverviewCard';
import ScreenWrapper from '@components/ScreenWrapper';
import SkeletonHandover from '@components/SkeletonHandover';
import HomeBanner, {HomeBannerSkeleton} from '@components/Info/HomeBanner';
import TipJarPromptCard from '@components/TipJarPromptCard';
import HomeTouchArea from '@components/PlusAds/HomeTouchArea';
import PlusHomeCard from '@components/PlusAds/PlusHomeCard';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import * as DS from '@userActions/DrinkingSession';
import * as App from '@userActions/App';
import * as Session from '@userActions/Session';
import Timing from '@userActions/Timing';
import ScrollView from '@components/ScrollView';
import useLocalize from '@hooks/useLocalize';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useHomeStats from '@hooks/useHomeStats';
import useLastSession from '@hooks/useLastSession';
import Text from '@components/Text';
import StartSessionButtonAndPopover from '@components/StartSessionButtonAndPopover';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import LiveSessionCard from '@components/LiveSessionCard';
import NearbyCard from '@components/Nearby/NearbyCard';
import NearbyHomeLine from '@components/Nearby/NearbyHomeLine';
import NotificationBell from '@components/NotificationCenter/NotificationBell';
import SessionInvitesCard from '@components/SessionInvitesCard';
import LateDrinksCard from '@components/LateDrinksCard';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import Button from '@components/Button';
import SessionsCalendarCompactSkeleton from '@components/SessionsCalendar/SessionsCalendarCompactSkeleton';
import NoSessionsInfo from '@components/NoSessionsInfo';
import FirstDrinkList from '@components/FirstDrinkList';
import useNetwork from '@hooks/useNetwork';
import useBottomTabBarHeight from '@hooks/useBottomTabBarHeight';
import FriendSuggestionsSection from '@components/FriendSuggestions/FriendSuggestionsSection';
import SessionFeed from '@components/SessionFeed';
import FeedIntro from '@components/FeedIntro';
import getFeedIntroState from '@components/FeedIntro/getFeedIntroState';
import useExperimentExposure from '@hooks/useExperimentExposure';
import useFeatureFlag from '@hooks/useFeatureFlag';
import {useIsLeavingLiveSession} from '@hooks/useIsLeavingSession';
import useScrollToTopOnTabPress from '@hooks/useScrollToTopOnTabPress';
import useStyleUtils from '@hooks/useStyleUtils';
import useToday from '@hooks/useToday';
import HomeHeaderSkeleton from './HomeScreenSkeleton';
import getHomeContentState from './getHomeContentState';

const isSessionOngoingSelector = (session: OnyxEntry<DrinkingSession>) =>
  !!session?.ongoing;

type HomeScreenProps = StackScreenProps<
  BottomTabNavigatorParamList,
  typeof SCREENS.HOME
>;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function HomeScreen({route}: HomeScreenProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {auth} = useFirebase();
  const {translate} = useLocalize();
  // Inset for the native tab bar, which overlays the scene: scroll content and
  // the FAB both clear it by this much (plus a small margin).
  const bottomTabBarHeight = useBottomTabBarHeight();
  const startButtonBottom = bottomTabBarHeight + 16;
  const user = auth.currentUser;
  // Hoisted to a simple local so the per-user last-viewed lookup and the
  // manual memo/callback dependencies below reference a stable identifier
  // (the React Compiler can't preserve memoization keyed on a `user?.uid`
  // optional-chain expression directly).
  const uid = user?.uid;
  const [loadingText] = useOnyx(ONYXKEYS.APP_LOADING_TEXT);
  // Only whether a session is live: the live card reads the session itself, so
  // a quick-add re-renders the card, not all of Home.
  const [isSessionOngoing] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA, {
    selector: isSessionOngoingSelector,
  });
  const isLeavingLiveSession = useIsLeavingLiveSession();
  const [lastViewedByUser] = useOnyx(ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE);
  const [snapshotUpdateID] = useOnyx(ONYXKEYS.SESSIONS_SNAPSHOT_UPDATE_ID);
  // The signed-in user's OWN last-viewed day (the home calendar is always self).
  const lastViewedForUser = uid ? lastViewedByUser?.[uid] : undefined;
  // `useCurrentUserData` returns {} (truthy) while loading; the readiness gates
  // and header below treat `undefined` as "not loaded", so map empty → undefined.
  const currentUserData = useCurrentUserData();
  const userData = isEmptyObject(currentUserData) ? undefined : currentUserData;
  const preferences = useCurrentUserPreferences();
  const drinkingSessionData = useCurrentUserDrinkingSessions();
  // The snapshot is windowed (see `SessionWindow`); paging the compact
  // calendar past it widens the own-session map through the same month-window
  // fetch a friend's calendar uses. The spinner rides on the month header.
  const {isFetchingOlderMonths} = useDrinkingSessionsFetch(uid ?? '');
  const {isOffline} = useNetwork();
  // Whether Home is the focused screen. Used to stop the (heavy, colored)
  // compact calendar from PAINTING while Home sits blurred underneath an RHP
  // (e.g. a friend's profile) or another tab. See the calendar's visibility
  // gate in `renderMainContent`.
  const isFocused = useIsFocused();
  const [localPosition, setLocalPosition] = useState<DateString | 'current'>(
    'current',
  );
  const thisMonth = startOfMonth(useToday()).getTime();
  const hasMarkedReadyRef = useRef(false);
  // The feed is a list of its own and does this for itself.
  const scrollViewRef = useRef<RNScrollView>(null);
  useScrollToTopOnTabPress(scrollViewRef);
  // Most recent completed session, for the "last session" banner (null when
  // there's no history; a brand-new user shows no banner).
  const lastSession = useLastSession();
  // The session feed below the calendar (RFC §10). Read as a hook so the
  // remote kill switch takes Home back to the plain scroll without a restart.
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  // Home is where the feed's two groups first differ, and where everybody ends
  // up, so the experiment that changes nothing is counted here too.
  useExperimentExposure('SESSION_FEED');
  useExperimentExposure('AA_CHECK');
  // Kiroku Plus's own ads, or the tip jar's card: the first thing that differs.
  useExperimentExposure('KIROKU_PLUS');
  useExperimentExposure('KIROKU_PLUS_B');
  // The bell in the header (docs/notifications.md). It reads its own data.
  const isBellShown = useFeatureFlag('NOTIFICATION_BELL');
  const areSuggestionsEnabled = useFeatureFlag('FRIEND_SUGGESTIONS');
  const isFirstRunSetupEnabled = useFeatureFlag('FIRST_RUN_SETUP');
  // The feed waits for its one-time screen (docs/session-feed.md, 8.10), which
  // comes up over Home for a user who hasn't been past it yet.
  const {isFeedShown, isFeedIntroDue} = getFeedIntroState(
    isFeedEnabled,
    preferences,
  );

  // The calendar's visible month: the last-viewed day from an enlarged calendar
  // / day-overview scroll when present, otherwise the locally-navigated month.
  // Deriving it (rather than syncing via an effect) means it's already correct
  // on the first render after the modal dismisses: home updates while still
  // hidden underneath, so the user never sees the month flip from today. The
  // per-user map is reset on app launch, so a cold start shows today. Home stays
  // mounted for days: left on the current month, it moves on when that ends.
  const visibleDate = useMemo<DateData>(
    () =>
      dateToDateData(
        getVisibleDay(lastViewedForUser ?? localPosition, thisMonth),
      ),
    [lastViewedForUser, localPosition, thisMonth],
  );

  // While Home sits blurred under the enlarged calendar or the day-overview
  // scroll, that screen rewrites this user's last-viewed slot each time its
  // scroll comes to rest. On native, Home is NOT frozen underneath a root-stack
  // modal, so each such write would re-render the hidden compact calendar and
  // rebuild the month stats, competing with the modal's own scroll work on the
  // JS thread. Hold the month the calendar was last focused on until Home is
  // focused again; while focused the live derivation is used directly, so the
  // switch happens in the same render that unhides the calendar and the user
  // still never sees the month flip.
  const [heldVisibleDate, setHeldVisibleDate] = useState<DateData>(visibleDate);
  if (isFocused && heldVisibleDate !== visibleDate) {
    setHeldVisibleDate(visibleDate);
  }
  const calendarVisibleDate = isFocused ? visibleDate : heldVisibleDate;

  // Manual month navigation overrides the synced value, so clear this user's own
  // per-user slot.
  const onDateChange = useCallback(
    (nextDate: DateData) => {
      setLocalPosition(getCalendarPosition(new Date(nextDate.timestamp)));
      if (uid) {
        App.clearLastViewedCalendarDate(uid);
      }
    },
    [uid],
  );

  const monthlyStats = useHomeStats(calendarVisibleDate);

  useEffect(() => {
    // Reconcile the live buffer with the snapshot. The snapshot's update id
    // travels with it (written in the same batch), so the sync can tell a
    // snapshot older than the buffer's acknowledged writes from a newer one.
    DS.syncLocalLiveSessionData(drinkingSessionData, snapshotUpdateID);
  }, [drinkingSessionData, snapshotUpdateID]);

  useFocusEffect(
    React.useCallback(() => {
      // Presence heartbeat on home focus: the server recomputes user_status
      // from the caller's own sessions, so no client-supplied data is sent.
      if (!user || !userData || !preferences) {
        return;
      }

      syncUserStatus();
    }, [user, userData, preferences]),
  );

  // Fire the "home is ready" side effects exactly once, when all the initial
  // data has arrived. The screen renders skeletons in the meantime, so these
  // side effects no longer gate the visible UI.
  useEffect(() => {
    if (
      hasMarkedReadyRef.current ||
      !!loadingText ||
      !preferences ||
      !userData ||
      !user
    ) {
      return;
    }
    hasMarkedReadyRef.current = true;
    Session.setHasCheckedAutoLogin(true);
    Timing.end(CONST.TIMING.HOMEPAGE_INITIAL_RENDER);
  }, [loadingText, preferences, userData, user]);

  // Signing out empties `auth.currentUser` before Firebase tells its listeners,
  // so Home can still render for a moment before it unmounts.
  if (!user) {
    return null;
  }

  // Render the shell + skeletons immediately. Real components swap in for
  // their skeletons as each piece of data resolves. A brand-new user with no
  // sessions gets a welcome/empty state instead of the calendar + stats.
  // Require `profile` (not just `userData`): a failed/incomplete ProvisionUser
  // can leave `userData` truthy while `profile` is still undefined. Gating the
  // header on the profile keeps it from rendering against profile-less data.
  const isUserDataReady = !!userData?.profile;
  const isFeedIntroVisible =
    isFeedIntroDue && isFocused && isUserDataReady && !loadingText;
  // `preferences` / `drinkingSessionData` are undefined only until `app/open`
  // delivers the snapshot (or a warm cache hydrates). While they're unresolved
  // we show skeletons online, or an offline "can't load" notice when offline
  // with nothing cached, never a false "no sessions" welcome. See
  // `getHomeContentState` for what counts as a new user.
  const contentState = getHomeContentState(
    preferences,
    drinkingSessionData,
    isOffline,
    userData?.earliest_session_at !== undefined,
  );
  // "People you may know" stays out of the way of logging, of the welcome and
  // of the feed's one-time screen (docs/friend-suggestions.md, 4).
  const areSuggestionsAllowed =
    areSuggestionsEnabled &&
    contentState === 'data' &&
    !isSessionOngoing &&
    !isFeedIntroDue;

  const isLiveCardShown = !!isSessionOngoing && !isLeavingLiveSession;
  // With a session live there is none to start, and its card is above.
  const areFirstDrinksShown =
    isFirstRunSetupEnabled && contentState === 'empty' && !isLiveCardShown;
  // Their buttons end at the right edge, under the start button on a small
  // screen, so they get to scroll clear of it.
  const contentPaddingBottom = areFirstDrinksShown
    ? startButtonBottom + variables.floatingActionButtonSize
    : startButtonBottom;

  // The skeletons of the banner and the main content go at once when this ends,
  // so the two fade as one. The header doesn't wait for it: its own data is
  // enough, and it stays put when the sessions are gone for a moment.
  const isContentLoading = contentState === 'loading';
  const isBannerLoading = isContentLoading && !isFeedShown && !isLiveCardShown;

  const renderMainContent = () => {
    if (contentState === 'offlineUnavailable') {
      return (
        <NoSessionsInfo
          title={translate('homeScreen.offlineNoData.title')}
          message={translate('homeScreen.offlineNoData.message')}
        />
      );
    }
    if (contentState === 'empty') {
      if (!isFirstRunSetupEnabled) {
        return <NoSessionsInfo />;
      }
      return areFirstDrinksShown ? <FirstDrinkList /> : null;
    }
    // contentState === 'data': both values are resolved; the guard re-narrows
    // them for the type system (and is a harmless defensive fallback).
    if (!preferences || drinkingSessionData === undefined) {
      return null;
    }
    return (
      <>
        {/* The one gated tip-jar ask. Usually null; when it opens (after a
            session summary closes, see TipJarPromptCard) it sits between the
            session banner and the overview. */}
        <TipJarPromptCard />
        {/* Kiroku Plus has the same place while the plan is on: at most one of
            the two ever shows. */}
        <PlusHomeCard />
        {/* The overview sits above the calendar so its position stays fixed as
         *  the user pages months. The calendar's row count (5 vs 6 weeks)
         *  varies, and keeping it last confines that height change to the
         *  bottom of the scroll. */}
        {/* Home stats display toggles: flip these to show/hide sections:
         *   showTitle           : the "This month" heading
         *   showWeeklyUnits     : the per-week units bar chart
         *   showMonthComparison : the trend arrow + previous-month value */}
        <MonthlyOverviewCard
          stats={monthlyStats}
          showTitle
          showWeeklyUnits={false}
          showMonthComparison
        />
        {/* Keep the compact calendar mounted across blur (preserving its heavy
            `useLazyMarkedDates` index, see the loadingText overlay note below)
            but stop it PAINTING while Home isn't the focused screen. When an RHP
            such as a friend's profile opens over Home, the tab briefly
            re-renders / unfreezes during the transition; without this gate the
            viewer's own day tiles flash at unsettled positions before they're
            clipped offscreen: the stray "orphan tiles" on the profile's entry.
            Gating visibility (not mounting) avoids both that flash and a
            skeleton swap when Home regains focus. */}
        <View style={isFocused ? undefined : styles.opacity0}>
          <SessionsCalendar
            userID={user.uid}
            visibleDate={calendarVisibleDate}
            onDateChange={onDateChange}
            drinkingSessionData={drinkingSessionData}
            preferences={preferences}
            isFetchingOlderMonths={isFetchingOlderMonths}
          />
        </View>
      </>
    );
  };

  // While a session is live, its card sits at the very top. Otherwise the
  // last-session banner does, unless the feed is on: its newest card says the
  // same. A brand-new user (no completed session and not in one) shows neither.
  // Invites to friends' sessions follow, one compact row, so they never push
  // adding a drink further down than that (`SessionInvitesCard`). Friends who
  // might be nearby come after them, in the same shape (`NearbyCard`).
  const renderBanner = () => {
    if (isLiveCardShown) {
      return (
        <>
          <LiveSessionCard />
          <NearbyHomeLine />
        </>
      );
    }
    if (lastSession && !isFeedShown) {
      return (
        <HomeBanner
          tone="neutral"
          label={translate('homeScreen.banners.lastSession.label')}
          detail={translate('homeScreen.banners.lastSession.summary', {
            when: lastSession.when,
            units: lastSession.units,
          })}
          accessibilityLabel={translate('homeScreen.banners.lastSession.a11y', {
            when: lastSession.when,
            units: lastSession.units,
          })}
          onPress={() =>
            Navigation.navigate(
              ROUTES.DRINKING_SESSION_SUMMARY.getRoute(lastSession.sessionId),
            )
          }
        />
      );
    }
    return null;
  };

  const topBlock = (
    <>
      <SkeletonHandover
        isLoading={isBannerLoading}
        skeleton={<HomeBannerSkeleton />}>
        {renderBanner()}
      </SkeletonHandover>
      <SessionInvitesCard />
      <NearbyCard />
      <LateDrinksCard />
      <SkeletonHandover
        isLoading={isContentLoading}
        skeleton={
          <>
            <MonthlyOverviewCardSkeleton />
            <SessionsCalendarCompactSkeleton />
          </>
        }>
        {renderMainContent()}
      </SkeletonHandover>
    </>
  );

  return (
    <>
      <ScreenWrapper
        testID={HomeScreen.displayName}
        shouldShowOfflineIndicator={false}
        includeSafeAreaPaddingBottom={false}>
        {/* // TODO rewrite this into the HeaderWithBackButton component */}
        <SkeletonHandover
          isLoading={!isUserDataReady}
          skeleton={<HomeHeaderSkeleton />}>
          <View style={[styles.headerBar, styles.borderBottom, styles.ph2]}>
            <View
              style={[
                styles.flexRow,
                styles.alignItemsCenter,
                styles.justifyContentBetween,
                styles.w100,
              ]}>
              <Button
                testID="home-profile-button"
                style={[
                  styles.flexRow,
                  styles.bgTransparent,
                  // A long name ends in dots before the bell.
                  isBellShown && styles.flexShrink1,
                ]}
                onPress={() =>
                  Navigation.navigate(ROUTES.PROFILE.getRoute(user.uid))
                }>
                <ProfileImage
                  photoUrl={userData?.profile?.photo_url}
                  style={styles.avatarMedium}
                />
                <Text
                  style={[
                    styles.headerText,
                    styles.textLarge,
                    styles.ml3,
                    isBellShown && styles.flexShrink1,
                  ]}
                  numberOfLines={isBellShown ? 1 : undefined}>
                  {userData?.profile?.display_name ?? ''}
                </Text>
                <View style={styles.ml1}>
                  <SupporterBadgeForUser userID={user.uid} size="medium" />
                </View>
              </Button>
              {!!isBellShown && <NotificationBell />}
            </View>
          </View>
        </SkeletonHandover>
        {isFeedShown ? (
          // Decision 15: the live card, then the calendar, then the feed. The
          // feed is the scroll container and everything above it is its
          // header, so a long history virtualises instead of stacking views.
          <SessionFeed
            key={user.uid}
            userID={user.uid}
            header={topBlock}
            isReady={contentState === 'data' || contentState === 'empty'}
            isHeaderLoading={isContentLoading}
            areSuggestionsAllowed={areSuggestionsAllowed}
            contentContainerStyle={StyleUtils.getPaddingBottom(
              contentPaddingBottom,
            )}
            floatingButtonBottom={
              startButtonBottom +
              (variables.floatingActionButtonSize - variables.touchTargetSize) /
                2
            }
          />
        ) : (
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={[
              styles.ph4,
              StyleUtils.getPaddingBottom(contentPaddingBottom),
            ]}>
            {topBlock}
            <FriendSuggestionsSection
              userID={user.uid}
              isAllowed={areSuggestionsAllowed}
            />
          </ScrollView>
        )}
        <OfflineIndicator
          style={StyleUtils.getMarginBottom(bottomTabBarHeight)}
        />
        {/* Start-session FAB, floating bottom-right above the bottom tab bar.
            Home-only so the session modal's back-nav assumption (Home sits
            underneath the modal) stays intact. The bottom offset clears the
            native tab bar so the FAB doesn't merge with the rightmost tab. */}
        <View
          style={[
            styles.floatingActionButtonContainer,
            StyleUtils.getBottom(startButtonBottom),
          ]}>
          <StartSessionButtonAndPopover />
        </View>
      </ScreenWrapper>
      {/* Active operations (e.g. saving a session) take a full-screen overlay so
          they don't compete with the home UI for attention. Rendered as an
          overlay layer (not an early-return) so the heavy compact calendar stays
          mounted underneath: a transient loadingText must not tear it down and
          force a from-scratch re-render (the synchronous useLazyMarkedDates
          re-index) when it clears. */}
      {!!loadingText && (
        <FullScreenLoadingIndicator loadingText={loadingText} />
      )}
      {/* Mounted with the flag, so that Continue can slide it away. Up only
          while Home is in front and has something to show behind it. */}
      {isFeedEnabled ? (
        <FeedIntro
          isVisible={isFeedIntroVisible}
          userID={user.uid}
          profile={userData?.profile}
          preferences={preferences}
        />
      ) : null}
    </>
  );
}

HomeScreen.displayName = 'Home Screen';

/** Home, with its touches noticed for our own ads. */
function HomeScreenWithTouches({route, navigation}: HomeScreenProps) {
  return (
    <HomeTouchArea>
      <HomeScreen route={route} navigation={navigation} />
    </HomeTouchArea>
  );
}

export default HomeScreenWithTouches;
