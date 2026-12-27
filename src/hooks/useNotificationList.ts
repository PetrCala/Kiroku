import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {getNotificationList, getSeenAt} from '@libs/NotificationCenter/list';
import type {NotificationList} from '@libs/NotificationCenter/list';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NotificationsData} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import pkg from '../../package.json';
import useCurrentUserData from './useCurrentUserData';
import useFeatureFlagResolver from './useFeatureFlagResolver';
import useLocalize from './useLocalize';
import useNetwork from './useNetwork';
import useOwnDayStartHour from './useOwnDayStartHour';
import useWaitingNotifications from './useWaitingNotifications';

type UseNotificationList = {
  /** The signed-in user, whose list it is */
  userID: UserID | undefined;

  /** What this device holds. Undefined until a first page was read. */
  data: NotificationsData | undefined;

  /** Whether the device's storage has answered, with or without a list */
  isLoaded: boolean;

  /** The rows to show, and to count */
  list: NotificationList;

  /** When the list was last opened, here or on another device. Zero: never */
  seenAt: Timestamp;
};

/**
 * The notification center's data, for the bell and for the list behind it
 * (docs/notifications.md, 3). Both read it here, so they always agree.
 */
function useNotificationList(now: Timestamp): UseNotificationList {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {translate, preferredLocale} = useLocalize();
  const {isOffline} = useNetwork();
  const [data, dataMetadata] = useOnyx(ONYXKEYS.NOTIFICATIONS);
  const [seenAtByUser, seenAtMetadata] = useOnyx(
    ONYXKEYS.NOTIFICATIONS_SEEN_AT,
  );
  const [groupList] = useOnyx(ONYXKEYS.GROUP_LIST);
  const {blocked, timezone} = useCurrentUserData();
  const waiting = useWaitingNotifications();
  const isFlagEnabled = useFeatureFlagResolver();
  const dayStartHour = useOwnDayStartHour();

  const list = getNotificationList(data?.items, {
    waiting,
    blocked,
    isFlagEnabled,
    appVersion: pkg.version,
    now,
    isOffline,
    textContext: {
      translate,
      preferredLocale,
      timezone: timezone?.selected,
      dayStartHour,
      groups: groupList?.groups,
    },
  });

  return {
    userID,
    data,
    isLoaded:
      dataMetadata.status === 'loaded' && seenAtMetadata.status === 'loaded',
    list,
    seenAt: getSeenAt(data, userID ? seenAtByUser?.[userID] : undefined),
  };
}

export default useNotificationList;
