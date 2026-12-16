import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS} from '@libs/API/types';

describe('OpenSessionFeed route', () => {
  const route = getKirokuRoute(READ_COMMANDS.OPEN_SESSION_FEED);

  it('asks for the newest page without a cursor', () => {
    expect(route?.method).toBe('get');
    expect(route?.path).toBe('/v1/feed');
    expect(route?.toQuery?.({limit: 20, before: undefined})).toEqual({
      limit: 20,
    });
  });

  it('hands the cursor back as it came', () => {
    expect(route?.toQuery?.({limit: 20, before: 'opaque=='})).toEqual({
      limit: 20,
      before: 'opaque==',
    });
  });
});

describe('OpenFriendSession route', () => {
  const route = getKirokuRoute(READ_COMMANDS.OPEN_FRIEND_SESSION);

  it('reads one session of one person', () => {
    expect(route?.method).toBe('get');
    expect(route?.toPath?.({userID: 'owner-1', sessionId: 'abc_123'})).toBe(
      '/v1/users/owner-1/sessions/abc_123',
    );
    expect(route?.toQuery).toBeUndefined();
  });

  it('keeps a malformed id inside its own path segment', () => {
    expect(route?.toPath?.({userID: 'owner-1', sessionId: '../x?y'})).toBe(
      '/v1/users/owner-1/sessions/..%2Fx%3Fy',
    );
  });
});
