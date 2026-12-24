import isObject from 'lodash/isObject';
import type {
  Channel,
  ChannelAuthorizerGenerator,
  Options,
} from 'pusher-js/with-encryption';
import {InteractionManager} from 'react-native';
import Onyx from 'react-native-onyx';
import type {LiteralUnion} from 'type-fest';
import Log from '@libs/Log';
import ONYXKEYS from '@src/ONYXKEYS';
import type {OnyxUpdatesFromServer} from '@src/types/onyx';
import type DeepValueOf from '@src/types/utils/DeepValueOf';
import TYPE from './EventType';
import Pusher from './library';

type Args = {
  appKey: string;
  cluster: string;
  authEndpoint: string;
};

type EventData = {
  chunk?: string;
  id?: string;
  index?: number;
  final?: boolean;
} & OnyxUpdatesFromServer;

type ChunkedDataEvents = {chunks: unknown[]; receivedFinal: boolean};

type PusherWithAuthParams = InstanceType<typeof Pusher> & {
  config: {
    auth?: {
      params?: unknown;
    };
  };
};

type PusherEventName = LiteralUnion<DeepValueOf<typeof TYPE>, string>;

type PusherSubscribtionErrorData = {
  type?: string;
  error?: string;
  status?: string;
};

let shouldForceOffline = false;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-level network state in the Pusher lib
Onyx.connect({
  key: ONYXKEYS.NETWORK,
  callback: network => {
    if (!network) {
      return;
    }
    shouldForceOffline = !!network.shouldForceOffline;
  },
});

let socket: PusherWithAuthParams | null;
let pusherSocketID = '';
// Whether this socket's connection has dropped or was held up while opening.
// Whatever the server sent in the meantime never reached this client.
let hasConnectionFaltered = false;
let customAuthorizer: ChannelAuthorizerGenerator;

const eventsBoundToChannels = new Map<Channel, Set<PusherEventName>>();

/**
 * Initialize our pusher lib
 * @returns resolves when Pusher has connected
 */
function init(args: Args, params?: unknown): Promise<void> {
  return new Promise(resolve => {
    if (socket) {
      resolve();
      return;
    }

    // Use this for debugging
    // Pusher.log = (message) => {
    //     if (window.console && window.console.log) {
    //         window.console.log(message);
    //     }
    // };

    const options: Options = {
      cluster: args.cluster,
      authEndpoint: args.authEndpoint,
    };

    if (customAuthorizer) {
      options.authorizer = customAuthorizer;
    }

    socket = new Pusher(args.appKey, options);
    // If we want to pass params in our requests to api.php we'll need to add it to socket.config.auth.params
    // as per the documentation
    // (https://pusher.com/docs/channels/using_channels/connection#channels-options-parameter).
    // Any param mentioned here will show up in $_REQUEST when we call "AuthenticatePusher". Params passed here need
    // to pass our inputRules to show up in the request.
    if (params) {
      socket.config.auth = {};
      socket.config.auth.params = params;
    }

    hasConnectionFaltered = false;
    const markFaltered = () => {
      hasConnectionFaltered = true;
    };
    // The connection dropped or an attempt failed, and the next one is a second away.
    socket?.connection.bind('connecting_in', markFaltered);
    // Not connected after ten seconds of trying.
    socket?.connection.bind('unavailable', markFaltered);
    socket?.connection.bind('connected', () => {
      // Connected before: this one replaces a connection given up without a wait.
      if (pusherSocketID) {
        markFaltered();
      }
      pusherSocketID = socket?.connection.socket_id ?? '';
      resolve();
    });
  });
}

/**
 * Returns a Pusher channel for a channel name
 */
function getChannel(channelName: string): Channel | undefined {
  if (!socket) {
    return;
  }

  return socket.channel(channelName);
}

/**
 * Binds an event callback to a channel + eventName
 */
function bindEventToChannel(
  channel: Channel | undefined,
  eventName?: PusherEventName,
  eventCallback: (data: EventData) => void = () => {},
) {
  if (!eventName || !channel) {
    return;
  }

  const chunkedDataEvents: Record<string, ChunkedDataEvents> = {};
  const callback = (eventData: EventData) => {
    if (shouldForceOffline) {
      Log.info(
        '[Pusher] Ignoring a Push event because shouldForceOffline = true',
      );
      return;
    }

    let data: EventData;
    try {
      data = isObject(eventData)
        ? eventData
        : (JSON.parse(eventData) as EventData);
    } catch (err) {
      // The raw event stays out of the alert: `Log.alert` mirrors its parameters into Crashlytics, and a payload can carry user data.
      Log.alert('[Pusher] Unable to parse single JSON event data from Pusher', {
        error: err,
      });
      return;
    }
    if (
      data.id === undefined ||
      data.chunk === undefined ||
      data.final === undefined
    ) {
      eventCallback(data);
      return;
    }

    // If we are chunking the requests, we need to construct a rolling list of all packets that have come through
    // Pusher. If we've completed one of these full packets, we'll combine the data and act on the event that it's
    // assigned to.

    // If we haven't seen this eventID yet, initialize it into our rolling list of packets.
    if (!chunkedDataEvents[data.id]) {
      chunkedDataEvents[data.id] = {chunks: [], receivedFinal: false};
    }

    // Add it to the rolling list.
    const chunkedEvent = chunkedDataEvents[data.id];
    if (data.index !== undefined) {
      chunkedEvent.chunks[data.index] = data.chunk;
    }

    // If this is the last packet, mark that we've hit the end.
    if (data.final) {
      chunkedEvent.receivedFinal = true;
    }

    // Only call the event callback if we've received the last packet and we don't have any holes in the complete
    // packet.
    if (
      chunkedEvent.receivedFinal &&
      chunkedEvent.chunks.length === Object.keys(chunkedEvent.chunks).length
    ) {
      try {
        eventCallback(JSON.parse(chunkedEvent.chunks.join('')) as EventData);
      } catch (err) {
        // No raw payload here either, for the same reason as the single-event alert above.
        Log.alert(
          '[Pusher] Unable to parse chunked JSON response from Pusher',
          {error: err},
        );

        // Using console.error is helpful here because it will print a usable stack trace to the console to debug where the error comes from
        console.error(err);
      }

      delete chunkedDataEvents[data.id];
    }
  };

  channel.bind(eventName, callback);
  if (!eventsBoundToChannels.has(channel)) {
    eventsBoundToChannels.set(channel, new Set());
  }
  eventsBoundToChannels.get(channel)?.add(eventName);
}

/**
 * Subscribe to a channel and an event
 * @param [onResubscribe] Called when the subscription goes through after a time
 * without a connection, so events may have been missed: on every success after
 * the first, and on the first one too if the connection faltered before it.
 */
function subscribe(
  channelName: string,
  eventName?: PusherEventName,
  eventCallback: (data: EventData) => void = () => {},
  onResubscribe = () => {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    InteractionManager.runAfterInteractions(() => {
      // Either subscribe() ran before init(), or a sign-out or a forced update
      // took the socket down before this ran. Rejected, not thrown: out here
      // an error reaches no caller and crashes the app.
      if (!socket) {
        reject(
          new Error(
            '[Pusher] No socket to subscribe on: disconnected in the meantime, or not initialized yet',
          ),
        );
        return;
      }

      Log.info('[Pusher] Attempting to subscribe to channel', false, {
        channelName,
        eventName,
      });
      let channel = getChannel(channelName);

      if (!channel?.subscribed) {
        channel = socket.subscribe(channelName);
        let isBound = false;
        channel.bind('pusher:subscription_succeeded', () => {
          // Check so that we do not bind another event with each reconnect attempt
          if (!isBound) {
            bindEventToChannel(channel, eventName, eventCallback);
            resolve();
            isBound = true;
            if (!hasConnectionFaltered) {
              return;
            }
          }

          // When subscribing for the first time we register a success callback that can be
          // called multiple times when the subscription succeeds again in the future
          // e.g. as a result of Pusher disconnecting and reconnecting. This callback does
          // not fire on a first subscription_succeeded event that nothing held up.
          onResubscribe();
        });

        channel.bind(
          'pusher:subscription_error',
          (data: PusherSubscribtionErrorData = {}) => {
            const {type, error, status} = data;
            Log.hmmm(
              '[Pusher] Issue authenticating with Pusher during subscribe attempt.',
              {
                channelName,
                status,
                type,
                error,
              },
            );
            reject(error);
          },
        );
      } else {
        bindEventToChannel(channel, eventName, eventCallback);
        resolve();
      }
    });
  });
}

/**
 * A custom authorizer allows us to take a more fine-grained approach to
 * authenticating Pusher. e.g. we can handle failed attempts to authorize
 * with an expired authToken and retry the attempt.
 */
function registerCustomAuthorizer(authorizer: ChannelAuthorizerGenerator) {
  customAuthorizer = authorizer;
}

/**
 * Disconnect from Pusher
 */
function disconnect() {
  if (!socket) {
    Log.info(
      '[Pusher] Attempting to disconnect from Pusher before initialisation has occurred, ignoring.',
    );
    return;
  }

  socket.disconnect();
  socket = null;
  pusherSocketID = '';
}

function getPusherSocketID(): string {
  return pusherSocketID;
}

if (typeof window !== 'undefined') {
  /**
   * Pusher socket for debugging purposes
   */
  window.getPusherInstance = () => socket;
}

export {
  init,
  subscribe,
  getChannel,
  disconnect,
  registerCustomAuthorizer,
  TYPE,
  getPusherSocketID,
};
