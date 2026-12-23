import {useEffect, useRef} from 'react';
import {reportNotificationsSeen} from '@userActions/NotificationCenter';
import type {NotificationsData} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import useNetwork from './useNetwork';

type UseSeenCatchUpProps = {
  /** What the device holds, with the server's last known time in it */
  data: NotificationsData | undefined;

  /** Whether the device's storage has answered */
  isLoaded: boolean;

  /** When the list was last opened, here or on another device */
  seenAt: Timestamp;
};

/**
 * Tells the server when the list was last opened, if it missed that. Once when
 * the component mounts and once each time the connection comes back, whatever
 * comes of it. The bell uses it for the app opening, the list for a visit.
 */
function useSeenCatchUp({data, isLoaded, seenAt}: UseSeenCatchUpProps) {
  const {isOffline} = useNetwork();
  const hasTriedRef = useRef(false);
  const isServerBehind = seenAt > (data?.seen_at ?? 0);

  useEffect(() => {
    if (isOffline) {
      hasTriedRef.current = false;
      return;
    }
    if (!isLoaded || hasTriedRef.current) {
      return;
    }
    hasTriedRef.current = true;
    if (isServerBehind) {
      reportNotificationsSeen(seenAt);
    }
  }, [isOffline, isLoaded, isServerBehind, seenAt]);
}

export default useSeenCatchUp;
