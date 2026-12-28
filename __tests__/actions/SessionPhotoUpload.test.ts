/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The list of photos on their way to a session. What this pins down: photos
 * upload a few at a time in the order picked, each reports its own progress,
 * a failed one waits for a retry (without being prepared again) or a discard,
 * and a stored one leaves the list and asks the live session to resync.
 */
import type * as HttpsErrorModule from '@libs/Errors/HttpsError';
import type * as SessionPhotoUploadModule from '@userActions/SessionPhotoUpload';
import CONST from '@src/CONST';

type Deferred = {
  resolve: () => void;
  reject: (error: Error) => void;
  onProgress: (progress: string | null) => void;
};

const mockUploads: Deferred[] = [];
const mockPreparePhoto = jest.fn((photo: {uri: string}) =>
  Promise.resolve({uri: `${photo.uri}-prepared`, width: 1080, height: 720}),
);
const mockReleasePhoto = jest.fn();
const mockResync = jest.fn();

jest.mock('@libs/SessionPhotoPicker', () => ({
  preparePhoto: (photo: {uri: string}) => mockPreparePhoto(photo),
  releasePhoto: (uri: string) => {
    mockReleasePhoto(uri);
  },
}));

jest.mock('@userActions/Image', () => ({
  uploadImage: jest.fn(
    (
      _kind: string,
      _uri: string,
      onProgress: (progress: string | null) => void,
    ) =>
      new Promise<void>((resolve, reject) => {
        mockUploads.push({resolve, reject, onProgress});
      }),
  ),
}));

jest.mock('@userActions/DrinkingSession', () => ({
  resyncSessionAfterPhotoUpload: (sessionId: string) => {
    mockResync(sessionId);
  },
}));

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {warn: jest.fn()},
}));

const {STATUS} = CONST.SESSION_PHOTO_UPLOAD;

let Upload: typeof SessionPhotoUploadModule;

/** Let every settled promise run its callbacks. */
async function flush() {
  for (let i = 0; i < 5; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

function statuses(sessionId = 's1') {
  return Upload.getPendingSessionPhotos(sessionId).map(upload => upload.status);
}

beforeEach(() => {
  jest.resetModules();
  mockUploads.length = 0;
  mockPreparePhoto.mockClear();
  mockReleasePhoto.mockClear();
  mockResync.mockClear();
  // A fresh module, so no test inherits another's list.
  Upload = require('@userActions/SessionPhotoUpload') as typeof Upload;
});

it('uploads a few at a time, in the order picked', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}, {uri: 'b'}, {uri: 'c'}]);
  await flush();

  expect(statuses()).toEqual([
    STATUS.UPLOADING,
    STATUS.UPLOADING,
    STATUS.WAITING,
  ]);
  expect(mockUploads).toHaveLength(CONST.SESSION_PHOTO_UPLOAD.MAX_CONCURRENT);

  mockUploads[0].resolve();
  await flush();

  // The first is stored and gone; the third has taken its slot.
  expect(Upload.getPendingSessionPhotos('s1').map(u => u.previewUri)).toEqual([
    'b',
    'c',
  ]);
  expect(statuses()).toEqual([STATUS.UPLOADING, STATUS.UPLOADING]);
  expect(mockResync).toHaveBeenCalledWith('s1');
  expect(mockReleasePhoto).toHaveBeenCalledWith('a');
  expect(mockReleasePhoto).toHaveBeenCalledWith('a-prepared');
});

it('reports each upload its own progress', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}, {uri: 'b'}]);
  await flush();

  mockUploads[1].onProgress('42.00%');

  const [first, second] = Upload.getPendingSessionPhotos('s1');
  expect(first.progress).toBe(0);
  expect(second.progress).toBeCloseTo(0.42);
});

it('keeps a failed upload for a retry that does not prepare it again', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}]);
  await flush();
  mockUploads[0].reject(new Error('Image upload failed with status 500'));
  await flush();

  expect(statuses()).toEqual([STATUS.FAILED]);
  expect(mockResync).not.toHaveBeenCalled();

  const [failed] = Upload.getPendingSessionPhotos('s1');
  Upload.retrySessionPhotoUpload(failed.id);
  await flush();

  expect(statuses()).toEqual([STATUS.UPLOADING]);
  expect(mockUploads).toHaveLength(2);
  expect(mockPreparePhoto).toHaveBeenCalledTimes(1);

  mockUploads[1].resolve();
  await flush();
  expect(statuses()).toEqual([]);
});

it('says when a photo failed at the limit of Plus, until it is tried again', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}, {uri: 'b'}]);
  await flush();
  // From the same module registry as the upload, or `instanceof` says no.
  const {default: HttpsError} = require<
    typeof HttpsErrorModule
  >('@libs/Errors/HttpsError');
  mockUploads[0].reject(
    new HttpsError({
      message: 'Too many photos',
      status: '409',
      data: {reason: 'plus_limit', feature: 'SESSION_PHOTOS', limit: 20},
    }),
  );
  mockUploads[1].reject(new Error('offline'));
  await flush();

  const [refused, failed] = Upload.getPendingSessionPhotos('s1');
  expect(refused.limitRefusal).toEqual({feature: 'SESSION_PHOTOS', limit: 20});
  expect(failed).not.toHaveProperty('limitRefusal');

  Upload.retrySessionPhotoUpload(refused.id);
  await flush();
  expect(Upload.getPendingSessionPhotos('s1')[0]).not.toHaveProperty(
    'limitRefusal',
  );
});

it('drops a failed upload when the user gives up on it', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}]);
  await flush();
  mockUploads[0].reject(new Error('offline'));
  await flush();

  const [failed] = Upload.getPendingSessionPhotos('s1');
  Upload.discardSessionPhotoUpload(failed.id);

  expect(statuses()).toEqual([]);
  expect(mockReleasePhoto).toHaveBeenCalledWith('a');
});

it('does not discard or retry an upload that is still running', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}]);
  await flush();
  const [running] = Upload.getPendingSessionPhotos('s1');

  Upload.discardSessionPhotoUpload(running.id);
  Upload.retrySessionPhotoUpload(running.id);

  expect(statuses()).toEqual([STATUS.UPLOADING]);
  expect(mockUploads).toHaveLength(1);
});

it('keeps each session to its own uploads, with a stable snapshot', async () => {
  Upload.addSessionPhotos('s1', [{uri: 'a'}]);
  Upload.addSessionPhotos('s2', [{uri: 'b'}]);
  await flush();

  expect(Upload.getPendingSessionPhotos('s1').map(u => u.previewUri)).toEqual([
    'a',
  ]);
  expect(Upload.getPendingSessionPhotos('s2').map(u => u.previewUri)).toEqual([
    'b',
  ]);
  // Unchanged list, same array: what `useSyncExternalStore` needs.
  expect(Upload.getPendingSessionPhotos('s1')).toBe(
    Upload.getPendingSessionPhotos('s1'),
  );
  expect(Upload.getPendingSessionPhotos('none')).toEqual([]);
});

it('tells subscribers about every change', async () => {
  const listener = jest.fn();
  const unsubscribe = Upload.subscribeToSessionPhotoUploads(listener);

  Upload.addSessionPhotos('s1', [{uri: 'a'}]);
  await flush();
  expect(listener).toHaveBeenCalled();

  listener.mockClear();
  unsubscribe();
  mockUploads[0].resolve();
  await flush();
  expect(listener).not.toHaveBeenCalled();
});

it('does nothing for a pick that came back empty', () => {
  const listener = jest.fn();
  Upload.subscribeToSessionPhotoUploads(listener);

  Upload.addSessionPhotos('s1', []);

  expect(listener).not.toHaveBeenCalled();
  expect(statuses()).toEqual([]);
});
