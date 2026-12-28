import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import type {ImageUploadKind} from '@libs/API/parameters';
import type Response from '@src/types/onyx/Response';

/** Extra context for an image upload (e.g. which session a session-image belongs to). */
type UploadImageMeta = {
  /** Target drinking-session id for `kind: 'session'` uploads. */
  sessionId?: string;

  /**
   * Pixel dimensions of the prepared image, required for `kind: 'session'`.
   * The bytes go straight to the bucket, so the server never sees them and
   * cannot measure them itself; the gallery lays out against these numbers
   * (RFC §4.2). `preparePhoto` reports what it actually produced.
   */
  width?: number;
  height?: number;
};

/** Reports how much of the upload has gone, from 0 to 1. */
type UploadProgressCallback = (progress: number) => void;

/** Every picker path encodes the photo it prepares as JPEG. */
const CONTENT_TYPE = 'image/jpeg';

/**
 * PUT the blob straight to the bucket's presigned URL via XHR. We use XHR (not
 * `fetch`) for one reason: `xhr.upload.onprogress` is the only cross-platform way
 * to drive the upload progress bar — `fetch` exposes no upload-progress signal.
 *
 * The URL is a GCS V4 presigned write URL: its authorization lives in the query
 * signature, so the PUT MUST send the exact Content-Type the URL was signed with
 * and MUST NOT attach a Bearer token (a second auth mechanism makes GCS reject
 * the request). The authenticated calls in this flow are the upload-url /
 * finalize requests, which go through the kiroku-api layer (Firebase ID token).
 */
function putBlobToBucket(
  uploadUrl: string,
  blob: Blob,
  onProgress: UploadProgressCallback,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', CONTENT_TYPE);

    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        // Guarantee the progress bar reaches 100% even if the last `onprogress`
        // fired short of the total.
        onProgress(1);
        resolve();
      } else {
        reject(new Error(`Image upload failed with status ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('Image upload failed'));
    xhr.send(blob);
  });
}

/**
 * Upload an image through the kiroku-api image pipeline (Kiroku #1059), the
 * generic replacement for the Firebase Storage client SDK:
 *
 *   1. `POST /v1/images/upload-url` → presigned bucket PUT URL + object path.
 *   2. XHR PUT the bytes straight to the bucket (drives the progress bar).
 *   3. `POST /v1/images/finalize` → server validates/moderates the object,
 *      applies its access policy and persists it. For `kind: 'avatar'` the
 *      response's onyxData merges the new public `profile.photo_url`, so the
 *      client never derives or sends the URL itself. For `kind: 'session'` it
 *      merges the photo onto the session, so the gallery and the calendar read
 *      it from the same place as the rest of the session.
 *
 * This is a foreground, online-only flow: the upload-url / finalize calls go
 * through `makeRequestWithSideEffects` (NOT the offline `API.write` queue) so we
 * can read each response and PUT the bytes between them. A 407 (expired token)
 * is handled by the Reauthentication middleware, which refreshes the token and
 * replays the request, returning the fresh response.
 *
 * @param kind Image kind (`avatar` or `session`).
 * @param uri Local URI of the image to upload.
 * @param onProgress Receives the share of the photo sent so far, from 0 to 1.
 * @param meta Extra context: `sessionId` plus the prepared image's dimensions
 *   for session photos.
 */
async function uploadImage(
  kind: ImageUploadKind,
  uri: string,
  onProgress: UploadProgressCallback,
  meta?: UploadImageMeta,
): Promise<void | Response> {
  if (!uri) {
    throw new Error('No image URI provided');
  }

  // 1. Mint a presigned upload URL (authenticated, via the kiroku-api layer).
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const uploadUrlResponse = await API.makeRequestWithSideEffects(
    READ_COMMANDS.GET_IMAGE_UPLOAD_URL,
    {kind, contentType: CONTENT_TYPE, sessionId: meta?.sessionId},
  );
  if (
    !uploadUrlResponse ||
    !uploadUrlResponse.uploadUrl ||
    !uploadUrlResponse.objectPath
  ) {
    throw new Error('Image pipeline did not return an upload URL');
  }
  const {uploadUrl, objectPath} = uploadUrlResponse;

  // 2. Read the local file and PUT the bytes straight to the bucket.
  const blob = await fetch(uri).then(response => response.blob());
  await putBlobToBucket(uploadUrl, blob, onProgress);

  // 3. Finalize: server applies the access policy + persists. The avatar
  // `photo_url` merge rides back in the response's onyxData (applied by
  // SaveResponseInOnyx), so no client-side optimistic data is supplied here.
  // The two API calls (upload-url + finalize) can't be collapsed into one: the
  // bucket PUT between them must complete before the server can finalize.
  // eslint-disable-next-line rulesdir/no-api-side-effects-method, rulesdir/no-multiple-api-calls
  return API.makeRequestWithSideEffects(WRITE_COMMANDS.FINALIZE_IMAGE, {
    kind,
    objectPath,
    sessionId: meta?.sessionId,
    w: meta?.width,
    h: meta?.height,
  });
}

export {
  // eslint-disable-next-line import/prefer-default-export
  uploadImage,
};
