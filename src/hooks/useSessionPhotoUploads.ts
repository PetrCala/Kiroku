import {useCallback, useSyncExternalStore} from 'react';
import * as SessionPhotoUpload from '@userActions/SessionPhotoUpload';
import type {PendingSessionPhoto} from '@userActions/SessionPhotoUpload';
import type {DrinkingSessionId} from '@src/types/onyx';

/**
 * The photos on their way to a session, kept current as they upload. The list
 * lives outside the screen (see `SessionPhotoUpload`), so any gallery for the
 * session shows the same uploads.
 */
function useSessionPhotoUploads(
  sessionId: DrinkingSessionId,
): PendingSessionPhoto[] {
  const getSnapshot = useCallback(
    () => SessionPhotoUpload.getPendingSessionPhotos(sessionId),
    [sessionId],
  );
  return useSyncExternalStore(
    SessionPhotoUpload.subscribeToSessionPhotoUploads,
    getSnapshot,
  );
}

export default useSessionPhotoUploads;
