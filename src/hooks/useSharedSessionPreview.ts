import {useEffect, useState} from 'react';
import useNetwork from '@hooks/useNetwork';
import * as SharedSession from '@userActions/SharedSession';
import type {SharedSessionErrorKind} from '@userActions/SharedSession';
import type {SharedSessionPreview} from '@src/types/onyx';

type UseSharedSessionPreviewResult = {
  /** The session behind the code, once loaded */
  preview: SharedSessionPreview | undefined;

  /** Why the last load failed, if it did */
  loadError: SharedSessionErrorKind | undefined;

  /** Whether the device is offline, so nothing loads */
  isOffline: boolean;

  /** Load again after a failure */
  retry: () => void;
};

/**
 * The public preview of the live session behind a join code (RFC §7.3), for
 * the Join screen signed in and signed out: the server answers it without a
 * token. Loads on open, on a retry, and again when the connection comes back,
 * until a preview has loaded.
 */
function useSharedSessionPreview(
  code: string | undefined,
): UseSharedSessionPreviewResult {
  const {isOffline} = useNetwork();
  const [preview, setPreview] = useState<SharedSessionPreview>();
  const [loadError, setLoadError] = useState<SharedSessionErrorKind>();
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!code || isOffline || preview) {
      return;
    }
    let isCurrent = true;
    SharedSession.getSharedSessionPreview(code)
      .then(sessionPreview => {
        if (!isCurrent) {
          return;
        }
        setLoadError(undefined);
        setPreview(sessionPreview);
      })
      .catch((error: unknown) => {
        if (!isCurrent) {
          return;
        }
        setLoadError(SharedSession.getSharedSessionErrorKind(error));
      });
    return () => {
      isCurrent = false;
    };
  }, [code, isOffline, preview, loadAttempt]);

  const retry = () => {
    setLoadError(undefined);
    setLoadAttempt(attempt => attempt + 1);
  };

  return {preview, loadError, isOffline, retry};
}

export default useSharedSessionPreview;
