import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';

const ID = '-Ngroup00000000000ab';
const ONE = `/v1/groups/${ID}`;

type Command =
  | (typeof READ_COMMANDS)[keyof typeof READ_COMMANDS]
  | (typeof SIDE_EFFECT_REQUEST_COMMANDS)[keyof typeof SIDE_EFFECT_REQUEST_COMMANDS];

/**
 * Every route of docs/groups.md, 8.3, in its order, and the one of
 * docs/group-statistics.md, 7.3.
 */
const ROUTES: Array<
  [
    command: Command,
    method: 'get' | 'post',
    path: string,
    data?: Record<string, unknown>,
  ]
> = [
  [READ_COMMANDS.OPEN_GROUP_LIST, 'get', '/v1/groups'],
  [SIDE_EFFECT_REQUEST_COMMANDS.CREATE_GROUP, 'post', '/v1/groups'],
  [READ_COMMANDS.OPEN_GROUP, 'get', ONE],
  [SIDE_EFFECT_REQUEST_COMMANDS.UPDATE_GROUP, 'post', `${ONE}/update`],
  [SIDE_EFFECT_REQUEST_COMMANDS.DELETE_GROUP, 'post', `${ONE}/delete`],
  [SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE, 'get', `${ONE}/code`],
  [SIDE_EFFECT_REQUEST_COMMANDS.RESET_GROUP_CODE, 'post', `${ONE}/code/reset`],
  [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_GROUP, 'post', `${ONE}/invites`],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.WITHDRAW_GROUP_INVITE,
    'post',
    `${ONE}/invites/withdraw`,
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_INVITE_PREVIEW,
    'get',
    `${ONE}/invite`,
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_GROUP_INVITE,
    'post',
    `${ONE}/invites/respond`,
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW,
    'get',
    '/v1/groups/code/k7qx2mabcd',
    {code: 'k7qx2mabcd'},
  ],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_JOIN_PREVIEW,
    'get',
    '/v1/groups/code/k7qx2mabcd/preview',
    {code: 'k7qx2mabcd'},
  ],
  [SIDE_EFFECT_REQUEST_COMMANDS.JOIN_GROUP, 'post', '/v1/groups/join'],
  [SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_GROUP, 'post', `${ONE}/leave`],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.REMOVE_GROUP_MEMBER,
    'post',
    `${ONE}/members/remove`,
  ],
  [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE, 'post', `${ONE}/members/role`],
  [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_COMPARE, 'post', `${ONE}/compare`],
  [READ_COMMANDS.OPEN_GROUP_MONTHS, 'get', `${ONE}/month`],
  [READ_COMMANDS.OPEN_GROUP_FEED, 'get', `${ONE}/feed`],
  [READ_COMMANDS.OPEN_GROUP_STATISTICS, 'get', `${ONE}/statistics`],
  [SIDE_EFFECT_REQUEST_COMMANDS.ADD_GROUP_SESSION, 'post', `${ONE}/sessions`],
  [
    SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_SESSION_CODE,
    'get',
    `${ONE}/sessions/session-1/code`,
    {groupID: ID, sessionID: 'session-1'},
  ],
  [SIDE_EFFECT_REQUEST_COMMANDS.REPORT_GROUP, 'post', `${ONE}/report`],
];

// A row that's shorter than its test's parameters would get a `done` callback.
const CASES = ROUTES.map(
  ([command, method, path, data]) =>
    [command, method, path, data ?? {groupID: ID}] as const,
);
const COMMANDS = ROUTES.map(([command]) => command);

describe('the routes of groups', () => {
  it.each(CASES)('%s is %s %s', (command, method, path, data) => {
    const route = getKirokuRoute(command);
    expect(route?.method).toBe(method);
    expect(route?.toPath?.(data) ?? route?.path).toBe(path);
  });

  it.each(COMMANDS)('%s needs a signed-in user or says so', command => {
    const isPublic =
      command === SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW;
    expect(getKirokuRoute(command)?.requiresAuth ?? true).toBe(!isPublic);
  });

  it('keeps a malformed id inside its own path segment', () => {
    expect(
      getKirokuRoute(READ_COMMANDS.OPEN_GROUP)?.toPath?.({groupID: '../x?y'}),
    ).toBe('/v1/groups/..%2Fx%3Fy');
    expect(
      getKirokuRoute(
        SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW,
      )?.toPath?.({code: 'a/b'}),
    ).toBe('/v1/groups/code/a%2Fb');
  });

  it('pages the feed the way the feed on Home is paged', () => {
    const toQuery = getKirokuRoute(READ_COMMANDS.OPEN_GROUP_FEED)?.toQuery;
    expect(toQuery?.({groupID: ID, limit: 20, before: undefined})).toEqual({
      limit: 20,
    });
    expect(toQuery?.({groupID: ID, limit: 20, before: 'opaque=='})).toEqual({
      limit: 20,
      before: 'opaque==',
    });
  });

  it('asks for statistics from a day on', () => {
    const toQuery = getKirokuRoute(
      READ_COMMANDS.OPEN_GROUP_STATISTICS,
    )?.toQuery;
    expect(toQuery?.({groupID: ID, since: '2026-10-01'})).toEqual({
      since: '2026-10-01',
    });
  });
});
