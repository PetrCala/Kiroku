import {useCallback, useEffect, useRef, useState} from 'react';
import {openNotifications} from '@userActions/NotificationCenter';
import type {NotificationsData} from '@src/types/onyx';
import useNetwork from './useNetwork';

/** Enough rows to fill a tall phone. Below that, older pages come unasked. */
const MIN_ROWS = 12;

type UseNotificationPagesProps = {
  /** What the device holds */
  data: NotificationsData | undefined;

  /** Whether that is known yet */
  isLoaded: boolean;

  /** How many of the records have a row */
  rowCount: number;
};

type FirstRead = 'pending' | 'failed' | 'done';

type UseNotificationPages = {
  /** How getting a first page is going, for a device that had no list */
  firstRead: FirstRead;

  /** An older page is on its way */
  isLoadingMore: boolean;

  /** Read the newest page again */
  refresh: () => Promise<void>;

  /** Show older rows. A no-op when there are none */
  loadMore: () => void;
};

/**
 * Reads the pages of the notification list (docs/notifications.md, 4.2). App
 * open brings the newest one and a new notification arrives by itself, so
 * opening the list reads nothing, unless the device has no list at all.
 *
 * A page can come without a single row: the record of an answered request has
 * none, for one. So older pages are read until there are as many rows as the
 * reader has room for, not merely one per scroll.
 *
 * One request runs at a time. The newest page replaces the list and an older
 * one merges into it, so an older one landing on a fresh newest page would
 * leave a hole between the two.
 */
function useNotificationPages({
  data,
  isLoaded,
  rowCount,
}: UseNotificationPagesProps): UseNotificationPages {
  const [reading, setReading] = useState<'newest' | 'older'>();
  // How the last request ended. Undefined before one has.
  const [outcome, setOutcome] = useState<'done' | 'failed'>();
  const [wantedRows, setWantedRows] = useState(MIN_ROWS);
  const inFlightRef = useRef<Promise<void> | null>(null);
  // Every cursor is tried once by itself. Scrolling to the end tries again.
  const triedCursorRef = useRef<string | undefined>(undefined);

  const hasData = data !== undefined;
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
      .then(hasAnswered => setOutcome(hasAnswered ? 'done' : 'failed'))
      .catch(() => setOutcome('failed'))
      .finally(() => {
        inFlightRef.current = null;
        setReading(undefined);
      });
    inFlightRef.current = promise;
    return promise;
  }, []);

  const {isOffline} = useNetwork({
    onReconnect: () => {
      // Lets the read below run again, for a list that never came.
      setOutcome(undefined);
    },
  });

  const canRead = isLoaded && !isOffline && !reading;

  useEffect(() => {
    if (!canRead || hasData || outcome || inFlightRef.current) {
      return;
    }
    request();
  }, [canRead, hasData, outcome, request]);

  useEffect(() => {
    if (
      !canRead ||
      !cursor ||
      rowCount >= wantedRows ||
      triedCursorRef.current === cursor ||
      inFlightRef.current
    ) {
      return;
    }
    request(cursor);
  }, [canRead, cursor, rowCount, wantedRows, request]);

  const refresh = (): Promise<void> => {
    // Back to one page: what the reader scrolled for before is gone with it.
    setWantedRows(MIN_ROWS);
    return inFlightRef.current
      ? inFlightRef.current.then(() => request())
      : request();
  };

  const loadMore = () => {
    if (!cursor) {
      return;
    }
    setWantedRows(rowCount + 1);
    if (isOffline || inFlightRef.current) {
      return;
    }
    request(cursor);
  };

  return {
    firstRead: hasData ? 'done' : (outcome ?? 'pending'),
    isLoadingMore: reading === 'older',
    refresh,
    loadMore,
  };
}

export default useNotificationPages;
