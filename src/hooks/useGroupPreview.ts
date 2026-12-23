import {useEffect, useState} from 'react';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import * as GroupMembership from '@userActions/GroupMembership';
import type {GroupID, GroupPreview} from '@src/types/onyx';
import useGroupsEnabled from './useGroupsEnabled';
import useNetwork from './useNetwork';

/** What the join screen was opened with: a link's code, or an invite. */
type GroupPreviewTarget = {
  /** The link's code, normalized (`normalizeGroupCode`) */
  code?: string;

  /** The group the user is invited to. Used when there's no code */
  invitedToGroupID?: GroupID;

  /** Whether somebody is signed in. Signed out it's the name and the picture */
  isSignedIn: boolean;
};

type GroupPreviewState = {
  /** The group, once it's loaded */
  preview: GroupPreview | undefined;

  /** Why it didn't load, if it didn't */
  errorKind: GroupErrorKind | undefined;

  /** Whether the device is offline, so nothing loads */
  isOffline: boolean;

  /** Try again */
  retry: () => void;
};

/**
 * What the user is about to join (docs/groups.md, 4.5), for the join screen.
 * Loads on open, on a retry, and when the connection comes back, until it's
 * there. Give the screen a `key` of its target, so that one link opened over
 * another starts from nothing.
 */
function useGroupPreview({
  code,
  invitedToGroupID,
  isSignedIn,
}: GroupPreviewTarget): GroupPreviewState {
  const isEnabled = useGroupsEnabled();
  const {isOffline} = useNetwork();
  const [preview, setPreview] = useState<GroupPreview>();
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isEnabled || isOffline || preview) {
      return;
    }
    let request: Promise<GroupPreview> | undefined;
    if (code) {
      request = GroupMembership.fetchGroupCodePreview(code, isSignedIn);
    } else if (invitedToGroupID && isSignedIn) {
      request = GroupMembership.fetchGroupInvitePreview(invitedToGroupID);
    }
    if (!request) {
      return;
    }
    let isCurrent = true;
    request
      .then(result => {
        if (!isCurrent) {
          return;
        }
        setErrorKind(undefined);
        setPreview(result);
      })
      .catch((error: unknown) => {
        if (!isCurrent) {
          return;
        }
        setErrorKind(GroupActions.getGroupErrorKind(error));
      });
    return () => {
      isCurrent = false;
    };
  }, [
    isEnabled,
    isOffline,
    preview,
    code,
    invitedToGroupID,
    isSignedIn,
    attempt,
  ]);

  const retry = () => {
    setErrorKind(undefined);
    setAttempt(current => current + 1);
  };

  return {preview, errorKind, isOffline, retry};
}

export default useGroupPreview;
export type {GroupPreviewState, GroupPreviewTarget};
