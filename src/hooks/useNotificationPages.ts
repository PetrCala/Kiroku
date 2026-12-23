import {useCallback, useEffect, useRef, useState} from 'react';
import {openNotifications} from '@userActions/NotificationCenter';
import type {NotificationsRead} from '@userActions/NotificationCenter';
import type {NotificationsData} from '@src/types/onyx';
import useNetwork from './useNetwork';

/** Enough rows to fill a tall phone. Below that, older pages come unasked. */
const MIN_ROWS = 12;

type UseNotificationPagesProps = {
  /** What the device holds */
  data: NotificationsData | undefined;

  /** Whether that is known yet */
  isLoaded: boolean;

  /** How many of the records are drawn as a row */
  rowCount: number;
};

type UseNotificationPages = {
  /** The device has no list, and the newest page is yet to answer */
  isPending: boolean;

  /** The newest page has come since the list was opened */
  hasReadNewest: boolean;

  /** An older page is on its way */
  isLoadingMore: boolean;

  /**
   * There's a page the reader is missing: the newest one, on a device without a
   * list, or an older one. Nothing asks for it again until they do.
   */
  hasFailed: boolean;

  /** That page is on its way again */
  isRetrying: boolean;

  /** Read the newest page again */
  refresh: () => Promise<void>;

  /** Read the page that failed again */
  retry: () => void;

  /** Show older rows. A no-op when there are none, or when they failed */
  loadMore: () => void;
};

/**
 * Reads the pages of the notification list (docs/notifications.md, 4.2). The
 * newest one is read each time the list opens, behind what the device holds:
 * that may be a single notification that arrived live, or lack one that didn't.
 *
 * A page can come without a single row: the record of an answered request has
 * none, for one. So older pages are read until there are as many rows as the
 * reader has room for, not merely one per scroll.
 *
 * One request runs at a time. The newest page replaces the list and an older
 * one merges into it, so an older one landing on a fresh newest page would
 * leave a hole between the two. App open can replace the list as well; when it
 * did, the newest page is read once more.
 */
function useNotificationPages({
  data,
  isLoaded,
  rowCount,
}: UseNotificationPagesProps): UseNotificationPages {
  const [reading, setReading] = useState<'newest' | 'older'>();
  // How the newest page went. Undefined while it's still to be read.
  const [newest, setNewest] = useState<'done' | 'failed'>();
  // The cursor of an older page that didn't come.
  const [failedCursor, setFailedCursor] = useState<string>();
  const [wantedRows, setWantedRows] = useState(MIN_ROWS);
  const inFlightRef = useRef<Promise<void> | null>(null);
  // Every cursor is tried once by itself.
  const triedCursorRef = useRef<string | undefined>(undefined);

  // Another device opening the list leaves `seen_at` here and nothing else.
  const hasList = data?.items !== undefined;
  const cursor = data?.next_cursor;

  const request = useCallback((before?: string): Promise<void> => {
    triedCursorRef.current = before;
    // The state follows a tick later, because effects start requests too. Until
    // then `inFlightRef` is what tells that one is running.
    const promise = Promise.resolve()
      .then(() => {
        setReading(before === undefined ? 'newest' : 'older');
        return openNotifications(before);
      })
      .catch((): NotificationsRead => 'failed')
      .then(result => {
        if (before === undefined) {
          setNewest(result === 'failed' ? 'failed' : 'done');
          return;
        }
        setFailedCursor(result === 'failed' ? before : undefined);
        if (result === 'outdated') {
          setNewest(undefined);
        }
      })
      .finally(() => {
        inFlightRef.current = null;
        setReading(undefined);
      });
    inFlightRef.current = promise;
    return promise;
  }, []);

  const {isOffline} = useNetwork({
    onReconnect: () =>
      // The connection may be why it failed, so it gets one more try.
      setNewest(previous => (previous === 'failed' ? undefined : previous)),
  });

  const canRead = isLoaded && !isOffline && !reading;

  useEffect(() => {
    if (!canRead || newest || inFlightRef.current) {
      return;
    }
    request();
  }, [canRead, newest, request]);

  useEffect(() => {
    if (
      !canRead ||
      !newest ||
      !cursor ||
      rowCount >= wantedRows ||
      triedCursorRef.current === cursor ||
      inFlightRef.current
    ) {
      return;
    }
    request(cursor);
  }, [canRead, newest, cursor, rowCount, wantedRows, request]);

  const hasNewestFailed = !hasList && newest === 'failed';
  const hasOlderFailed = !!cursor && cursor === failedCursor;

  const refresh = (): Promise<void> => {
    // Back to one page: what the reader scrolled for before is gone with it.
    setWantedRows(MIN_ROWS);
    setFailedCursor(undefined);
    return inFlightRef.current
      ? inFlightRef.current.then(() => request())
      : request();
  };

  const retry = () => {
    if (inFlightRef.current) {
      return;
    }
    if (hasNewestFailed) {
      request();
    } else if (hasOlderFailed) {
      request(cursor);
    }
  };

  const loadMore = () => {
    // The end of the list is reached again whenever its height changes, and a
    // failure changes it. Asking again from here would never stop.
    if (!cursor || hasOlderFailed) {
      return;
    }
    setWantedRows(rowCount + 1);
    if (isOffline || inFlightRef.current) {
      return;
    }
    request(cursor);
  };

  return {
    isPending: !hasList && !newest,
    hasReadNewest: newest === 'done',
    isLoadingMore: reading === 'older',
    hasFailed: hasNewestFailed || hasOlderFailed,
    isRetrying:
      (hasNewestFailed && reading === 'newest') ||
      (hasOlderFailed && reading === 'older'),
    refresh,
    retry,
    loadMore,
  };
}

export default useNotificationPages;
