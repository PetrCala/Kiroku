import React, {useEffect, useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import {ActivityIndicator, View} from 'react-native';
import Button from '@components/Button';
import FlatList from '@components/FlatList';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import NotificationRow from '@components/NotificationCenter/NotificationRow';
import NotificationsEmpty from '@components/NotificationCenter/NotificationsEmpty';
import WaitingNotificationRow from '@components/NotificationCenter/WaitingNotificationRow';
import {useUserData} from '@components/OnyxProvider';
import ScreenWrapper from '@components/ScreenWrapper';
import FriendListSectionHeader from '@components/Social/FriendListSectionHeader';
import FriendRowSkeleton from '@components/Social/FriendRowSkeleton';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useIsOnScreen from '@hooks/useIsOnScreen';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useNetwork from '@hooks/useNetwork';
import useNotificationList from '@hooks/useNotificationList';
import useNotificationPages from '@hooks/useNotificationPages';
import useNow from '@hooks/useNow';
import useSeenCatchUp from '@hooks/useSeenCatchUp';
import useSteadyPress from '@hooks/useSteadyPress';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import getDrawnRowOrder from '@libs/getDrawnRowOrder';
import Navigation from '@libs/Navigation/Navigation';
import formatShortTime from '@libs/NotificationCenter/formatShortTime';
import getRecordRoute from '@libs/NotificationCenter/getRecordRoute';
import {getUnreportedSeenAt, isNew} from '@libs/NotificationCenter/list';
import type {ToldNotification} from '@libs/NotificationCenter/list';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import {markNotificationsSeen} from '@userActions/NotificationCenter';
import CONFIG from '@src/CONFIG';
import ROUTES from '@src/ROUTES';
import type {Profile} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import NotFoundScreen from './ErrorScreen/NotFoundScreen';

/** Placeholder rows while there's nothing to show: enough to fill a phone. */
const SKELETON_ROWS = 8;

/** How close to the end, in visible lengths, older rows are asked for. */
const END_REACHED_THRESHOLD = 0.75;

type ListItem =
  | {type: 'header'; key: string; title: string}
  | {type: 'waiting'; key: string; notification: WaitingNotification}
  | {
      type: 'told';
      key: string;
      notification: ToldNotification;

      /** The person's, if it could be had. Absent on a row from Kiroku. */
      profile: Profile | undefined;
      isEarlier: boolean;
    }
  | {type: 'skeleton'; key: string};

function NotificationList() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const {isOffline} = useNetwork();
  const {timezone} = useCurrentUserData();
  const userDataList = useUserData();
  const sessions = useCurrentUserDrinkingSessions();
  const isOnScreen = useIsOnScreen();
  const now = useNow(isOnScreen);
  const {userID, data, isLoaded, list, seenAt} = useNotificationList(now);
  const {waiting, told} = list;
  const answerIfSteady = useSteadyPress(
    getDrawnRowOrder(
      waiting.map(({notification}) => notification),
      isOffline,
    ),
  );

  const {
    isPending,
    hasReadNewest,
    isLoadingMore,
    hasFailed,
    isRetrying,
    refresh,
    retry,
    loadMore,
  } = useNotificationPages({data, isLoaded, rowCount: told.length});

  // Where "New" starts. Taken when the list first has something to go by, and
  // held for as long as it's open: marking it all as seen a moment later must
  // not move the rows under the reader.
  const [newSince, setNewSince] = useState<Timestamp>();
  const [isNewSinceFinal, setIsNewSinceFinal] = useState(false);
  if (isLoaded && data && newSince === undefined) {
    setNewSince(seenAt);
    setIsNewSinceFinal(seenAt > 0);
  } else if (hasReadNewest && !isNewSinceFinal) {
    // A list started by a live notification doesn't say when it was last
    // opened, and older ones would all come in as new. The newest page says.
    const serverSeenAt = data?.seen_at ?? 0;
    if (serverSeenAt < seenAt) {
      setNewSince(serverSeenAt);
    }
    setIsNewSinceFinal(true);
  }

  // Whatever is on the screen counts as seen, also what arrives while it is.
  const unreportedSeenAt = getUnreportedSeenAt(data?.items, seenAt);
  useEffect(() => {
    if (!isOnScreen || !userID || !isLoaded || !unreportedSeenAt) {
      return;
    }
    markNotificationsSeen(userID, unreportedSeenAt);
  }, [isOnScreen, userID, isLoaded, unreportedSeenAt]);
  // After the effect above, so that what it sends isn't sent twice.
  useSeenCatchUp({data, isLoaded, seenAt});

  const {pendingIDs, retry: retryProfiles} = useMissingProfiles([
    ...waiting.map(({notification}) => notification.actorID ?? ''),
    ...told.map(({record}) => record.actor_id ?? ''),
  ]);
  const getProfile = (actorID: string | undefined) =>
    actorID ? userDataList?.[actorID]?.profile : undefined;
  // A row whose person is still being fetched is a placeholder. It's never left
  // out: once the answer is in, it shows with their name or without.
  const isPlaceholder = (actorID: string | undefined) =>
    !!actorID && pendingIDs.has(actorID);

  // With nothing but placeholders to draw, the list stays as it is while it
  // loads, without the headings.
  const hasRowToDraw = told.some(({record}) => !isPlaceholder(record.actor_id));
  const isReading = !isOffline && (isPending || (isLoadingMore && !hasFailed));
  const isLoading =
    !isLoaded || (told.length === 0 ? isReading : !hasRowToDraw);

  const drawn = isLoading ? [] : told;
  const fresh = drawn.filter(({record}) => isNew(record, newSince ?? 0));
  const earlier = drawn.filter(({record}) => !isNew(record, newSince ?? 0));

  const toItem = (
    notification: ToldNotification,
    isEarlier: boolean,
  ): ListItem => {
    const {id, actor_id: actorID} = notification.record;
    return isPlaceholder(actorID)
      ? {type: 'skeleton', key: id}
      : {
          type: 'told',
          key: id,
          notification,
          profile: getProfile(actorID),
          isEarlier,
        };
  };
  const items: ListItem[] = [];
  if (waiting.length > 0) {
    items.push({
      type: 'header',
      key: 'waiting-header',
      title: translate('notificationCenter.waiting', {count: waiting.length}),
    });
    waiting.forEach(({notification}) =>
      items.push({
        type: isPlaceholder(notification.actorID) ? 'skeleton' : 'waiting',
        key: notification.key,
        notification,
      }),
    );
  }
  if (fresh.length > 0) {
    items.push({
      type: 'header',
      key: 'new-header',
      title: translate('notificationCenter.new', {count: fresh.length}),
    });
    fresh.forEach(notification => items.push(toItem(notification, false)));
  }
  if (earlier.length > 0) {
    // On its own it needs no name.
    if (items.length > 0) {
      items.push({
        type: 'header',
        key: 'earlier-header',
        title: translate('notificationCenter.earlier'),
      });
    }
    earlier.forEach(notification => items.push(toItem(notification, true)));
  }
  if (isLoading) {
    for (let index = 0; index < SKELETON_ROWS; index += 1) {
      items.push({type: 'skeleton', key: `skeleton-${index}`});
    }
  }

  const [isRefreshing, setIsRefreshing] = useState(false);
  const readAgain = () => {
    setIsRefreshing(true);
    retryProfiles();
    refresh().finally(() => setIsRefreshing(false));
  };
  const tryAgain = () => {
    retryProfiles();
    retry();
  };

  const renderItem = ({item}: ListRenderItemInfo<ListItem>) => {
    if (item.type === 'header') {
      return <FriendListSectionHeader title={item.title} />;
    }
    if (item.type === 'skeleton') {
      return <FriendRowSkeleton />;
    }
    if (item.type === 'waiting') {
      return (
        <WaitingNotificationRow
          notification={item.notification}
          profile={getProfile(item.notification.actorID)}
          onAnswer={answerIfSteady}
        />
      );
    }
    const {record, sender, text} = item.notification;
    const isFromKiroku = sender === 'kiroku';
    const {profile} = item;
    const route = getRecordRoute(record, sessions);
    // There's nothing to see on the profile of somebody without one.
    const isDeadEnd =
      !isFromKiroku &&
      !profile &&
      !!record.actor_id &&
      route === ROUTES.PROFILE.getRoute(record.actor_id);
    const personName =
      profile?.display_name ??
      translate('sharedSessionInvites.homeCard.someone');
    return (
      <NotificationRow
        photoUrl={isFromKiroku ? undefined : profile?.photo_url}
        isFromKiroku={isFromKiroku}
        name={isFromKiroku ? CONFIG.APP_NAME_VERBOSE : personName}
        time={formatShortTime(record.created_at, {
          now,
          timezone: timezone?.selected,
          preferredLocale,
          translate,
        })}
        text={text}
        isEarlier={item.isEarlier}
        onPress={
          route && !isDeadEnd ? () => Navigation.navigate(route) : undefined
        }
        testID={`notification-${record.id}`}
      />
    );
  };

  const renderEmpty = () => {
    if (hasFailed && !isOffline) {
      return (
        <NotificationsEmpty
          title={translate('genericErrorScreen.title')}
          action={{
            text: translate('genericErrorScreen.refresh'),
            isLoading: isRetrying,
            onPress: tryAgain,
          }}
        />
      );
    }
    if (isOffline && (!data?.items || !!data.next_cursor)) {
      // "Nothing here yet" would be a guess.
      return (
        <NotificationsEmpty
          title={translate('homeScreen.offlineNoData.title')}
        />
      );
    }
    return (
      <NotificationsEmpty
        title={translate('notificationCenter.empty.title')}
        message={translate('notificationCenter.empty.message')}
      />
    );
  };

  const renderFooter = () => {
    // An empty list says it all in the middle of the screen.
    if (items.length === 0 || isOffline) {
      return null;
    }
    if (hasFailed) {
      return (
        <View style={[styles.alignItemsCenter, styles.p3]}>
          <Button
            small
            text={translate('genericErrorScreen.refresh')}
            isLoading={isRetrying}
            onPress={tryAgain}
            testID="notifications-retry"
          />
        </View>
      );
    }
    if (!isLoadingMore || isLoading) {
      return null;
    }
    return (
      <View style={[styles.alignItemsCenter, styles.p3]}>
        <ActivityIndicator
          size="small"
          color={theme.spinner}
          testID="notifications-loading-more"
        />
      </View>
    );
  };

  return (
    <FlatList
      accessibilityLabel={translate('notificationCenter.title')}
      data={items}
      renderItem={renderItem}
      keyExtractor={item => item.key}
      contentContainerStyle={styles.flexGrow1}
      refreshing={isRefreshing}
      onRefresh={readAgain}
      onEndReached={loadMore}
      onEndReachedThreshold={END_REACHED_THRESHOLD}
      ListEmptyComponent={renderEmpty()}
      ListFooterComponent={renderFooter()}
      testID="notifications-list"
    />
  );
}

/**
 * The list behind the bell on Home (docs/notifications.md, 3.2): what waits for
 * an answer, what came since the list was last opened, and the rest, newest
 * first. Behind `NOTIFICATION_BELL`: with it off, the route shows the not-found
 * view.
 */
function NotificationCenterScreen() {
  const {translate} = useLocalize();
  const isEnabled = useFeatureFlag('NOTIFICATION_BELL');
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={NotificationCenterScreen.displayName}>
      <HeaderWithBackButton
        title={translate('notificationCenter.title')}
        onBackButtonPress={Navigation.goBack}
        shouldAlignTitleStart
      />
      <NotificationList />
    </ScreenWrapper>
  );
}

NotificationCenterScreen.displayName = 'NotificationCenterScreen';

export default NotificationCenterScreen;
