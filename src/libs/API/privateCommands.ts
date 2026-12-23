import type Request from '@src/types/onyx/Request';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from './types';

/**
 * Nearby friends (docs/nearby-join.md, 4.5). A ping says which part of town the
 * user is in, and every answer says which friends are close by.
 */
const NEARBY_COMMANDS: ReadonlySet<string> = new Set([
  WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
  SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING,
  SIDE_EFFECT_REQUEST_COMMANDS.GET_NEARBY_MATCHES,
  SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH,
  SIDE_EFFECT_REQUEST_COMMANDS.ASK_NEARBY_FRIEND,
  SIDE_EFFECT_REQUEST_COMMANDS.CLEAR_NEARBY,
]);

/** The realtime sign-in, whose answer lets its holder listen as the user. */
const PUSHER_AUTH_COMMAND = 'AuthenticatePusher';

function isNearbyCommand(command: string): boolean {
  return NEARBY_COMMANDS.has(command);
}

/**
 * Whether what a command sends and gets back stays out of the logs. Only its
 * name may be written there.
 */
function isPrivateCommand(command: string): boolean {
  return command === PUSHER_AUTH_COMMAND || isNearbyCommand(command);
}

/** A request as it may be logged: of a private command, only the name. */
function getLoggableRequest(
  request: Request,
): Request | Pick<Request, 'command'> {
  return isPrivateCommand(request.command)
    ? {command: request.command}
    : request;
}

export {getLoggableRequest, isNearbyCommand, isPrivateCommand};
