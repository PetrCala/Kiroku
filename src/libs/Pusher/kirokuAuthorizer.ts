import type {
  ChannelAuthorizerGenerator,
  ChannelAuthorizationCallback,
} from 'pusher-js/with-encryption';
import {KIROKU_DIRECT_PATHS} from '@libs/API/kirokuRoutes';
import * as ApiUtils from '@libs/ApiUtils';
import getCurrentClientHeader from '@libs/currentClientHeader';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';

/** The auth-data shape Pusher's authorization callback accepts (`{auth, ...}`). */
type ChannelAuthData = Parameters<ChannelAuthorizationCallback>[1];

/**
 * Custom Pusher channel authorizer for kiroku-api. pusher-js's default
 * authorizer POSTs `socket_id` + `channel_name` to the auth endpoint but cannot
 * attach our `Authorization: Bearer <Firebase ID token>` header, which
 * `POST /v1/pusher/auth` requires (it is guarded by the same `authenticate`
 * middleware as every other endpoint). This authorizer adds that header.
 */
const kirokuPusherAuthorizer: ChannelAuthorizerGenerator = channel => ({
  authorize(socketId, callback) {
    const user = getFirebaseAuth().currentUser;
    if (!user) {
      callback(
        new Error('Cannot authorize Pusher: no authenticated user'),
        null,
      );
      return;
    }

    user
      .getIdToken()
      .then(token => {
        const body = `socket_id=${encodeURIComponent(socketId)}&channel_name=${encodeURIComponent(channel.name)}`;
        return fetch(
          `${ApiUtils.getKirokuApiRoot()}${KIROKU_DIRECT_PATHS.PUSHER_AUTH}`,
          {
            method: 'post',
            headers: {
              Authorization: `Bearer ${token}`,
              // eslint-disable-next-line @typescript-eslint/naming-convention -- HTTP header name
              'Content-Type': 'application/x-www-form-urlencoded',
              ...getCurrentClientHeader(),
            },
            body,
          },
        );
      })
      .then(response => {
        if (!response.ok) {
          callback(
            new Error(
              `Pusher channel authorization failed (${response.status})`,
            ),
            null,
          );
          return;
        }
        response
          .json()
          .then((authData: ChannelAuthData) => callback(null, authData))
          .catch((error: Error) => callback(error, null));
      })
      .catch((error: Error) => callback(error, null));
  },
});

export default kirokuPusherAuthorizer;
