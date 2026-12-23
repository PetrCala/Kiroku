import React, {useEffect, useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import {ActivityIndicator, View} from 'react-native';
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
import useFeatureFlag from '@hooks/useFeatureFlag';
import useIsOnScreen from '@hooks/useIsOnScreen';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useNetwork from '@hooks/useNetwork';
import useNotificationList from '@hooks/useNotificationList';
import useNotificationPages from '@hooks/useNotificationPages';
import useNow from '@hooks/useNow';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import formatShortTime from '@libs/NotificationCenter/formatShortTime';
import getRecordRoute from '@libs/NotificationCenter/getRecordRoute';
import {getUnreportedSeenAt, isNew} from '@libs/NotificationCenter/list';
import type {ToldNotification} from '@libs/NotificationCenter/list';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import {markNotificationsSeen} from '@userActions/NotificationCenter';
import CONFIG from '@src/CONFIG';
import type {Profile} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import NotFoundScreen from './ErrorScreen/NotFoundScreen';

/** Placeholder rows for the first load: enough to fill a phone. */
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

      /** The person's. Absent on a row from Kiroku. */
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
  const isOnScreen = useIsOnScreen();
  const now = useNow(isOnScreen);
  const {userID, data, isLoaded, list, seenAt} = useNotificationList(now);
  const {waiting, told} = list;

  // Where "New" starts. Taken once, when the list first has something to go
  // by, and held for as long as it's open: marking it all as seen a moment
  // later must not move the rows under the reader.
  const [newSince, setNewSince] = useState<Timestamp>();
  if (newSince === undefined && isLoaded && data) {
    setNewSince(seenAt);
  }

  // Whatever is on the screen counts as seen, also what arrives while it is.
  const unreportedSeenAt = getUnreportedSeenAt(data?.items, seenAt);
  useEffect(() => {
    if (!isOnScreen || !userID || !isLoaded || !unreportedSeenAt) {
      return;
    }
    markNotificationsSeen(userID, unreportedSeenAt);
  }, [isOnScreen, userID, isLoaded, unreportedSeenAt]);

  const {firstRead, isLoadingMore, refresh, loadMore} = useNotificationPages({
    data,
    isLoaded,
    rowCount: told.length,
  });

  const {isFetching: isFetchingProfiles, retry: retryProfiles} =
    useMissingProfiles([
      ...waiting.map(({notification}) => notification.actorID ?? ''),
      ...told.map(({record}) => record.actor_id ?? ''),
    ]);
  const getProfile = (actorID: string | undefined) =>
    actorID ? userDataList?.[actorID]?.profile : undefined;

  // A person's row waits for their profile. An account that is gone never gets
  // one, so its rows never show.
  const shown = told.filter(
    ({sender, record}) => sender === 'kiroku' || !!getProfile(record.actor_id),
  );
  const fresh = shown.filter(({record}) => isNew(record, newSince ?? 0));
  const earlier = shown.filter(({record}) => !isNew(record, newSince ?? 0));

  const isMissingRows = !data || shown.length < told.length;
  const isReading =
    !isOffline &&
    (firstRead === 'pending' ||
      (told.length > 0 && isFetchingProfiles) ||
      isLoadingMore);
  const isLoading = !isLoaded || (shown.length === 0 && isReading);

  const toItem = (
    notification: ToldNotification,
    isEarlier: boolean,
  ): ListItem => ({
    type: 'told',
    key: notification.record.id,
    notification,
    profile: getProfile(notification.record.actor_id),
    isEarlier,
  });
  const items: ListItem[] = [];
  if (waiting.length > 0) {
    items.push({
      type: 'header',
      key: 'waiting-header',
      title: translate('notificationCenter.waiting', {count: waiting.length}),
    });
    waiting.forEach(({notification}) =>
      items.push({type: 'waiting', key: notification.key, notification}),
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
        />
      );
    }
    const {record, sender, text} = item.notification;
    const isFromKiroku = sender === 'kiroku';
    const route = getRecordRoute(record);
    return (
      <NotificationRow
        photoUrl={isFromKiroku ? undefined : item.profile?.photo_url}
        isFromKiroku={isFromKiroku}
        name={
          isFromKiroku
            ? CONFIG.APP_NAME_VERBOSE
            : (item.profile?.display_name ?? '')
        }
        time={formatShortTime(record.created_at, {
          now,
          timezone: timezone?.selected,
          preferredLocale,
          translate,
        })}
        text={text}
        isEarlier={item.isEarlier}
        onPress={route ? () => Navigation.navigate(route) : undefined}
        testID={`notification-${record.id}`}
      />
    );
  };

  const renderEmpty = () => {
    if (firstRead === 'failed' && !isOffline) {
      return (
        <NotificationsEmpty
          title={translate('genericErrorScreen.title')}
          action={{
            text: translate('genericErrorScreen.refresh'),
            onPress: readAgain,
          }}
        />
      );
    }
    if (isOffline && isMissingRows) {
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
      ListFooterComponent={
        isLoadingMore && shown.length > 0 ? (
          <View style={[styles.alignItemsCenter, styles.p3]}>
            <ActivityIndicator
              size="small"
              color={theme.spinner}
              testID="notifications-loading-more"
            />
          </View>
        ) : null
      }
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
