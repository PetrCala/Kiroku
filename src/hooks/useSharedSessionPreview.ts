import {useEffect, useState} from 'react';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useNetwork from '@hooks/useNetwork';
import {getSessionErrorKind} from '@libs/SessionErrorKind';
import type {SessionErrorKind} from '@libs/SessionErrorKind';
import {getJoinCodePreview} from '@userActions/JoinedSession';
import * as SharedSession from '@userActions/SharedSession';
import type {JoinedSessionPreview, SharedSessionPreview} from '@src/types/onyx';

type UseSharedSessionPreviewResult = {
  /** The session behind the code, once loaded */
  preview: SharedSessionPreview | undefined;

  /**
   * Who is out behind the code, once loaded, when it's one to join sessions
   * with (docs/joined-sessions.md). Never with those switched off.
   */
  joinedPreview: JoinedSessionPreview | undefined;

  /** Why the last load failed, if it did */
  loadError: SessionErrorKind | undefined;

  /** Whether the device is offline, so nothing loads */
  isOffline: boolean;

  /** Load again after a failure */
  retry: () => void;
};

type LoadedPreview = {
  shared?: SharedSessionPreview;
  joined?: JoinedSessionPreview;
  error?: SessionErrorKind;
};

/** Load what the code opens, which is of either kind with joined sessions on. */
async function loadPreview(
  code: string,
  areJoinedSessionsOn: boolean,
): Promise<LoadedPreview> {
  if (!areJoinedSessionsOn) {
    try {
      return {shared: await SharedSession.getSharedSessionPreview(code)};
    } catch (error) {
      return {error: getSessionErrorKind(error)};
    }
  }
  const result = await getJoinCodePreview(code);
  if (result.kind === 'ok') {
    return result.type === 'joined'
      ? {joined: result.preview}
      : {shared: result.preview};
  }
  return {
    error:
      result.kind === 'not_found' || result.kind === 'rate_limited'
        ? result.kind
        : 'unknown',
  };
}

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
  const areJoinedSessionsOn = useJoinedSessionsEnabled();
  const [preview, setPreview] = useState<SharedSessionPreview>();
  const [joinedPreview, setJoinedPreview] = useState<JoinedSessionPreview>();
  const [loadError, setLoadError] = useState<SessionErrorKind>();
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!code || isOffline || preview || joinedPreview) {
      return;
    }
    let isCurrent = true;
    loadPreview(code, areJoinedSessionsOn).then(({shared, joined, error}) => {
      if (!isCurrent) {
        return;
      }
      setLoadError(error);
      setPreview(shared);
      setJoinedPreview(joined);
    });
    return () => {
      isCurrent = false;
    };
  }, [
    code,
    isOffline,
    preview,
    joinedPreview,
    areJoinedSessionsOn,
    loadAttempt,
  ]);

  const retry = () => {
    setLoadError(undefined);
    setLoadAttempt(attempt => attempt + 1);
  };

  return {preview, joinedPreview, loadError, isOffline, retry};
}

export default useSharedSessionPreview;
