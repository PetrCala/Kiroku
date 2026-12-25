import Log from '@libs/Log';
import getPlusLimitRefusal from '@libs/Plus/refusal';
import type {PlusLimitRefusal} from '@libs/Plus/refusal';
import * as SessionPhotoPicker from '@libs/SessionPhotoPicker';
import type {PickedPhoto, PreparedPhoto} from '@libs/SessionPhotoPicker/types';
import CONST from '@src/CONST';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {ValueOf} from 'type-fest';
import * as DS from './DrinkingSession';
import {uploadImage} from './Image';

/**
 * Photos on their way to a session (RFC §9).
 *
 * Each picked photo is prepared (resized and encoded), uploaded through the
 * image pipeline, and finalized by the server, whose response puts the photo
 * record on the session in Onyx. From then on the gallery shows it like any
 * other photo, so a photo leaves this list the moment its upload succeeds.
 *
 * The list lives in memory, outside any one screen: an upload keeps going, and
 * keeps its tile, when the user switches tabs or ends the session and lands on
 * its summary. It does not survive the app being closed, and nothing here is
 * queued for later. The upload talks straight to the bucket, so it needs a
 * connection while it runs, and a failed one waits for the user to retry it.
 */

type SessionPhotoUploadStatus = ValueOf<
  typeof CONST.SESSION_PHOTO_UPLOAD.STATUS
>;

/** One photo on its way to a session, as the gallery shows it. */
type PendingSessionPhoto = {
  /** Local id, for the gallery's key and for retrying or discarding it. */
  id: string;

  /** The session the photo goes to. */
  sessionId: DrinkingSessionId;

  /** The original on the device, shown on the tile while it uploads. */
  previewUri: string;

  /** Waiting its turn, uploading, or failed and waiting for a retry. */
  status: SessionPhotoUploadStatus;

  /** How much of the photo has reached the server, from 0 to 1. */
  progress: number;

  /** Why it failed, when it's the limit of photos without Kiroku Plus. */
  limitRefusal?: PlusLimitRefusal;
};

type UploadTask = PendingSessionPhoto & {
  picked: PickedPhoto;

  /** Kept after the first try, so a retry doesn't prepare the photo again. */
  prepared?: PreparedPhoto;
};

const NO_UPLOADS: PendingSessionPhoto[] = [];

let tasks: UploadTask[] = [];
let nextTaskId = 0;
const listeners = new Set<() => void>();
// One array per session, rebuilt only after a change, so `useSyncExternalStore`
// sees the same snapshot until there is something new to show.
const snapshots = new Map<DrinkingSessionId, PendingSessionPhoto[]>();

/** Tell listeners the list changed, rebuilding only the changed session's. */
function emit(sessionId: DrinkingSessionId): void {
  snapshots.delete(sessionId);
  listeners.forEach(listener => listener());
}

function findTask(id: string): UploadTask | undefined {
  return tasks.find(task => task.id === id);
}

function updateTask(id: string, patch: Partial<UploadTask>): void {
  const task = findTask(id);
  if (!task) {
    return;
  }
  tasks = tasks.map(other => (other.id === id ? {...other, ...patch} : other));
  emit(task.sessionId);
}

/** Drop a task and free whatever local copies it held. */
function removeTask(id: string): void {
  const task = findTask(id);
  if (!task) {
    return;
  }
  SessionPhotoPicker.releasePhoto(task.picked.uri);
  if (task.prepared) {
    SessionPhotoPicker.releasePhoto(task.prepared.uri);
  }
  tasks = tasks.filter(other => other.id !== id);
  emit(task.sessionId);
}

/**
 * `uploadImage` reports progress as a percentage string ("42.00%"), the shape
 * the avatar's upload popup reads. The tiles want a fraction.
 */
function toFraction(progress: string | null): number {
  const percent = Number.parseFloat(progress ?? '');
  if (!Number.isFinite(percent)) {
    return 0;
  }
  return Math.min(1, Math.max(0, percent / 100));
}

/** Start the next waiting photos, up to the number allowed at once. */
function startWaitingUploads(): void {
  let running = tasks.filter(
    task => task.status === CONST.SESSION_PHOTO_UPLOAD.STATUS.UPLOADING,
  ).length;
  tasks
    .filter(task => task.status === CONST.SESSION_PHOTO_UPLOAD.STATUS.WAITING)
    .forEach(task => {
      if (running >= CONST.SESSION_PHOTO_UPLOAD.MAX_CONCURRENT) {
        return;
      }
      running += 1;
      runUpload(task.id);
    });
}

/** Prepare and upload one photo, then start the next one waiting. */
async function uploadTask(id: string): Promise<void> {
  updateTask(id, {
    status: CONST.SESSION_PHOTO_UPLOAD.STATUS.UPLOADING,
    progress: 0,
    limitRefusal: undefined,
  });
  const task = findTask(id);
  if (!task) {
    return;
  }
  let isStored = false;
  try {
    const prepared =
      task.prepared ?? (await SessionPhotoPicker.preparePhoto(task.picked));
    updateTask(id, {prepared});
    let shownPercent = 0;
    await uploadImage(
      CONST.IMAGE_UPLOAD_KIND.SESSION,
      prepared.uri,
      progress => {
        const fraction = toFraction(progress);
        // Whole percents only: the tile can't show finer, and each change
        // re-renders the gallery.
        const percent = Math.floor(fraction * 100);
        if (percent !== shownPercent) {
          shownPercent = percent;
          updateTask(id, {progress: fraction});
        }
      },
      {
        sessionId: task.sessionId,
        width: prepared.width,
        height: prepared.height,
      },
    );
    isStored = true;
  } catch (error) {
    Log.warn('[SessionPhotoUpload] A session photo did not upload', {
      error: error instanceof Error ? error.message : String(error),
    });
    updateTask(id, {
      status: CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED,
      limitRefusal: getPlusLimitRefusal(error),
    });
  }
  if (isStored) {
    removeTask(id);
    DS.resyncSessionAfterPhotoUpload(task.sessionId);
  }
}

/** Run one upload; whichever way it ends, the next one waiting starts. */
function runUpload(id: string): void {
  uploadTask(id).then(startWaitingUploads, startWaitingUploads);
}

/**
 * Start uploading photos to a session. They upload in the order given, a few
 * at a time, and each shows as its own tile until it is stored.
 */
function addSessionPhotos(
  sessionId: DrinkingSessionId,
  photos: PickedPhoto[],
): void {
  if (photos.length === 0) {
    return;
  }
  const added = photos.map(photo => {
    nextTaskId += 1;
    return {
      id: `session-photo-upload-${nextTaskId}`,
      sessionId,
      previewUri: photo.uri,
      status: CONST.SESSION_PHOTO_UPLOAD.STATUS.WAITING,
      progress: 0,
      picked: photo,
    };
  });
  tasks = [...tasks, ...added];
  emit(sessionId);
  startWaitingUploads();
}

/** Try a failed upload again. */
function retrySessionPhotoUpload(id: string): void {
  if (findTask(id)?.status !== CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED) {
    return;
  }
  updateTask(id, {status: CONST.SESSION_PHOTO_UPLOAD.STATUS.WAITING});
  startWaitingUploads();
}

/** Give up on a failed upload. One still running can't be stopped. */
function discardSessionPhotoUpload(id: string): void {
  if (findTask(id)?.status !== CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED) {
    return;
  }
  removeTask(id);
}

/** The photos on their way to one session, oldest first. */
function getPendingSessionPhotos(
  sessionId: DrinkingSessionId,
): PendingSessionPhoto[] {
  const cached = snapshots.get(sessionId);
  if (cached) {
    return cached;
  }
  const pending = tasks
    .filter(task => task.sessionId === sessionId)
    .map(({id, previewUri, status, progress, limitRefusal}) => ({
      id,
      sessionId,
      previewUri,
      status,
      progress,
      ...(limitRefusal && {limitRefusal}),
    }));
  const snapshot = pending.length > 0 ? pending : NO_UPLOADS;
  snapshots.set(sessionId, snapshot);
  return snapshot;
}

/** Hear about every change to the list. Returns the way to stop. */
function subscribeToSessionPhotoUploads(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  addSessionPhotos,
  discardSessionPhotoUpload,
  getPendingSessionPhotos,
  retrySessionPhotoUpload,
  subscribeToSessionPhotoUploads,
};
export type {PendingSessionPhoto, SessionPhotoUploadStatus};
