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
