import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';

const ID = '-Nlink00000000000ab';
const ROOT = '/v1/joined-sessions';

/** Every route of joined sessions. */
const ROUTES = [
  [READ_COMMANDS.OPEN_JOINED_SESSION, 'get', `${ROOT}/${ID}`],
  [READ_COMMANDS.OPEN_JOINED_ENTRIES, 'get', `${ROOT}/${ID}/entries`],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.GET_JOINED_SESSION_CODE,
    'post',
    `${ROOT}/code`,
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.RESET_JOINED_SESSION_CODE,
    'post',
    `${ROOT}/code/reset`,
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_JOINED_SESSION,
    'post',
    `${ROOT}/invite`,
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.CANCEL_JOINED_INVITE,
    'post',
    `${ROOT}/${ID}/invite/cancel`,
  ],
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_JOINED_SESSION, 'post', `${ROOT}/join`],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_JOINED_INVITE,
    'post',
    `${ROOT}/${ID}/invite/respond`,
  ],
  [SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_JOINED_SESSION, 'post', `${ROOT}/leave`],
] as const;

describe('the routes of joined sessions', () => {
  it.each(ROUTES)('%s is %s %s', (command, method, path) => {
    const route = getKirokuRoute(command);
    expect(route?.method).toBe(method);
    expect(route?.toPath?.({joinedId: ID}) ?? route?.path).toBe(path);
    expect(route?.requiresAuth ?? true).toBe(true);
  });

  it('keeps a malformed id inside its own path segment', () => {
    expect(
      getKirokuRoute(READ_COMMANDS.OPEN_JOINED_SESSION)?.toPath?.({
        joinedId: '../x?y',
      }),
    ).toBe(`${ROOT}/..%2Fx%3Fy`);
  });
});

describe('asking for joined sessions on a route of every app', () => {
  const feedQuery = getKirokuRoute(READ_COMMANDS.OPEN_SESSION_FEED)?.toQuery;
  const previewQuery = getKirokuRoute(
    SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
  )?.toQuery;

  it('happens only when the request says so', () => {
    expect(feedQuery?.({limit: 20, before: 'x', joined: true})).toEqual({
      limit: 20,
      before: 'x',
      joined: 1,
    });
    expect(feedQuery?.({limit: 20})).toEqual({limit: 20});
    expect(previewQuery?.({code: 'ABC234', joined: true})).toEqual({joined: 1});
    expect(previewQuery?.({code: 'ABC234'})).toEqual({});
  });

  it("never happens on a crew's feed", () => {
    expect(
      getKirokuRoute(READ_COMMANDS.OPEN_GROUP_FEED)?.toQuery?.({
        limit: 20,
        joined: true,
      }),
    ).toEqual({limit: 20});
  });
});
