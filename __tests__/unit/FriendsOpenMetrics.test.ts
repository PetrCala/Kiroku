/* eslint-disable @typescript-eslint/naming-convention -- keys are trace metric and attribute names */
import getFriendsOpenTrace from '@libs/FriendsOpenMetrics/getFriendsOpenTrace';
import type {FriendsOpenRecord} from '@libs/FriendsOpenMetrics/getFriendsOpenTrace';
import type FriendsOpenMetricsType from '@libs/FriendsOpenMetrics/types';

const mockRecordTrace = jest.fn<
  Promise<void>,
  [string, Record<string, number>, Record<string, string>]
>(() => Promise.resolve());
jest.mock('@libs/Firebase/FirebasePerformance', () => ({
  __esModule: true,
  default: {
    recordTrace: (
      name: string,
      metrics: Record<string, number>,
      attributes: Record<string, string>,
    ) => mockRecordTrace(name, metrics, attributes),
  },
}));

const mockAddEventListener = jest.fn<
  () => void,
  [(state: {type: string}) => void]
>();
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: (listener: (state: {type: string}) => void) =>
      mockAddEventListener(listener),
  },
}));

/** An open that went the long way: placeholders, one read, rows, avatars. */
const FULL_OPEN: FriendsOpenRecord = {
  source: 'tab',
  open: 'first_in_run',
  network: 'wifi',
  skeletonAt: 40,
  requestStartAt: [60],
  requestEndAt: [460],
  rowsAt: 500,
  avatarsAt: 900,
  details: {
    saved_list: 'none',
    released_by: 'fetch',
    friends: 12,
    saved_list_age_min: 30,
  },
};

describe('getFriendsOpenTrace', () => {
  it('turns the marks of a full open into metrics', () => {
    expect(getFriendsOpenTrace(FULL_OPEN).metrics).toEqual({
      tap_to_skeleton_ms: 40,
      tap_to_request_ms: 60,
      request_ms: 400,
      batch_reads: 1,
      tap_to_rows_ms: 500,
      rows_to_avatars_ms: 400,
      friends: 12,
      saved_list_age_min: 30,
    });
  });

  it('turns the open into attributes', () => {
    expect(getFriendsOpenTrace(FULL_OPEN).attributes).toEqual({
      source: 'tab',
      open: 'first_in_run',
      saved_list: 'none',
      released_by: 'fetch',
      network: 'wifi',
    });
  });

  it('stays inside the five attributes Firebase allows', () => {
    const {attributes} = getFriendsOpenTrace(FULL_OPEN);
    expect(Object.keys(attributes).length).toBeLessThanOrEqual(5);
  });

  it('leaves out the metric of every mark that never came', () => {
    const {metrics} = getFriendsOpenTrace({
      source: 'tab',
      open: 'repeat',
      requestStartAt: [],
      requestEndAt: [],
      rowsAt: 80,
      details: {saved_list: 'yes', released_by: 'saved_list'},
    });
    // A saved list paints at once: no placeholders, and here no read yet.
    expect(metrics).toEqual({batch_reads: 0, tap_to_rows_ms: 80});
  });

  it('counts every batch read and times only the first', () => {
    const {metrics} = getFriendsOpenTrace({
      ...FULL_OPEN,
      requestStartAt: [60, 120, 700],
      requestEndAt: [460, 520],
    });
    expect(metrics.batch_reads).toBe(3);
    expect(metrics.tap_to_request_ms).toBe(60);
    expect(metrics.request_ms).toBe(400);
  });

  it('has no request_ms for a read that never settled', () => {
    const {metrics} = getFriendsOpenTrace({
      ...FULL_OPEN,
      requestEndAt: [],
    });
    expect(metrics.batch_reads).toBe(1);
    expect(metrics).not.toHaveProperty('request_ms');
  });

  it('has no rows_to_avatars_ms without rows, or with avatars before them', () => {
    expect(
      getFriendsOpenTrace({...FULL_OPEN, rowsAt: undefined}).metrics,
    ).not.toHaveProperty('rows_to_avatars_ms');
    expect(
      getFriendsOpenTrace({...FULL_OPEN, avatarsAt: 100}).metrics,
    ).not.toHaveProperty('rows_to_avatars_ms');
  });

  it('rounds to integers and drops numbers that are not times', () => {
    const {metrics} = getFriendsOpenTrace({
      ...FULL_OPEN,
      skeletonAt: 40.6,
      rowsAt: Number.NaN,
      requestStartAt: [-5],
      requestEndAt: [Number.POSITIVE_INFINITY],
      details: {friends: 11.6, saved_list_age_min: Number.NaN},
    });
    expect(metrics).toEqual({
      tap_to_skeleton_ms: 41,
      batch_reads: 1,
      friends: 12,
    });
    Object.values(metrics).forEach(value =>
      expect(Number.isInteger(value)).toBe(true),
    );
  });

  it('drops a negative count', () => {
    const {metrics} = getFriendsOpenTrace({
      ...FULL_OPEN,
      details: {friends: -1, saved_list_age_min: -5},
    });
    expect(metrics).not.toHaveProperty('friends');
    expect(metrics).not.toHaveProperty('saved_list_age_min');
  });

  it('lets the screen overrule the open kind, and leaves unset attributes out', () => {
    const {attributes} = getFriendsOpenTrace({
      source: 'notification',
      open: 'first_in_run',
      requestStartAt: [],
      requestEndAt: [],
      details: {open: 'repeat'},
    });
    expect(attributes).toEqual({source: 'notification', open: 'repeat'});
  });
});

describe('FriendsOpenMetrics (native)', () => {
  /** A fresh copy, since the module counts opens per app run. */
  function load(): FriendsOpenMetricsType {
    let loaded: FriendsOpenMetricsType | undefined;
    jest.isolateModules(() => {
      loaded =
        // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports
        (
          require('@libs/FriendsOpenMetrics/index.native') as {
            default: FriendsOpenMetricsType;
          }
        ).default;
    });
    if (!loaded) {
      throw new Error('FriendsOpenMetrics did not load');
    }
    return loaded;
  }

  const lastTrace = () => {
    const call = mockRecordTrace.mock.calls.at(-1);
    if (!call) {
      throw new Error('no trace was recorded');
    }
    return {name: call[0], metrics: call[1], attributes: call[2]};
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockRecordTrace.mockClear();
    mockAddEventListener.mockReset();
    // NetInfo hands a new listener the state it already holds.
    mockAddEventListener.mockImplementation(listener => {
      listener({type: 'cellular'});
      return () => {};
    });
  });

  it('records one friends_open trace when the avatars load', () => {
    const metrics = load();
    metrics.start('tab');
    jest.advanceTimersByTime(40);
    metrics.mark('skeleton_committed');
    metrics.mark('request_start');
    jest.advanceTimersByTime(300);
    metrics.mark('request_end');
    metrics.mark('rows_committed');
    metrics.setAttributes({
      saved_list: 'none',
      released_by: 'fetch',
      friends: 3,
    });
    jest.advanceTimersByTime(200);
    metrics.mark('avatars_loaded');
    jest.advanceTimersByTime(0);

    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    expect(lastTrace()).toEqual({
      name: 'friends_open',
      metrics: {
        tap_to_skeleton_ms: 40,
        tap_to_request_ms: 40,
        request_ms: 300,
        batch_reads: 1,
        tap_to_rows_ms: 340,
        rows_to_avatars_ms: 200,
        friends: 3,
      },
      attributes: {
        source: 'tab',
        open: 'first_in_run',
        saved_list: 'none',
        released_by: 'fetch',
        network: 'cellular',
      },
    });
  });

  it('records an open once, however it ends', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.mark('avatars_loaded');
    metrics.end();
    metrics.end();
    jest.advanceTimersByTime(60000);
    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
  });

  it('ends by itself after the cap when the avatars never report', () => {
    const metrics = load();
    metrics.start('deeplink');
    metrics.mark('rows_committed');
    jest.advanceTimersByTime(14000);
    expect(mockRecordTrace).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    expect(lastTrace().metrics).toHaveProperty('tap_to_rows_ms');
    expect(lastTrace().attributes.source).toBe('deeplink');
  });

  it('ends when told to, for a blur', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('skeleton_committed');
    metrics.end();
    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    expect(lastTrace().metrics).toHaveProperty('tap_to_skeleton_ms');
  });

  it('sends nothing for an open that showed neither placeholders nor rows', () => {
    const metrics = load();
    // A tap whose navigation never happened, or an arrival on another tab.
    metrics.start('tab');
    metrics.mark('request_start');
    metrics.end();
    metrics.start('notification');
    jest.advanceTimersByTime(60000);
    expect(mockRecordTrace).not.toHaveBeenCalled();
  });

  it('counts a first open and then repeats', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.end();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.end();
    expect(mockRecordTrace.mock.calls.map(call => call[2].open)).toEqual([
      'first_in_run',
      'repeat',
    ]);
  });

  it('starts one open when a tap and its focus both start', () => {
    const metrics = load();
    metrics.start('tab');
    jest.advanceTimersByTime(30);
    metrics.start('deeplink');
    metrics.mark('rows_committed');
    metrics.end();
    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    expect(lastTrace().attributes.source).toBe('tab');
  });

  it('ignores marks and attributes outside an open', () => {
    const metrics = load();
    metrics.mark('rows_committed');
    metrics.setAttributes({released_by: 'fetch'});
    metrics.end();
    expect(mockRecordTrace).not.toHaveBeenCalled();
  });

  it('keeps only the first of a mark that repeats', () => {
    const metrics = load();
    metrics.start('tab');
    jest.advanceTimersByTime(100);
    metrics.mark('rows_committed');
    jest.advanceTimersByTime(100);
    metrics.mark('rows_committed');
    metrics.end();
    expect(lastTrace().metrics.tap_to_rows_ms).toBe(100);
  });

  it('keeps an earlier attribute when a later call leaves it undefined', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.setAttributes({released_by: 'saved_list', saved_list: 'yes'});
    metrics.setAttributes({released_by: undefined, friends: 2});
    metrics.end();
    expect(lastTrace().attributes.released_by).toBe('saved_list');
    expect(lastTrace().metrics.friends).toBe(2);
  });

  it('keeps the first released_by, whatever follows', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.setAttributes({released_by: 'saved_list'});
    metrics.setAttributes({released_by: 'fetch', saved_list: 'yes'});
    metrics.end();
    expect(lastTrace().attributes.released_by).toBe('saved_list');
    expect(lastTrace().attributes.saved_list).toBe('yes');
  });

  it('does not let avatars end an open that has no rows yet', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('avatars_loaded');
    jest.advanceTimersByTime(0);
    expect(mockRecordTrace).not.toHaveBeenCalled();
    jest.advanceTimersByTime(100);
    metrics.mark('rows_committed');
    metrics.mark('avatars_loaded');
    jest.advanceTimersByTime(0);
    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    expect(lastTrace().metrics.rows_to_avatars_ms).toBe(0);
  });

  it('lets the rest of the commit land before an avatar mark ends the open', () => {
    // A first open with no photos on the first screen: the list stamps its rows
    // and its avatars, and only then do the screen above it stamp the read and
    // what released the list, all in the one commit.
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.mark('avatars_loaded');
    expect(mockRecordTrace).not.toHaveBeenCalled();
    metrics.setAttributes({saved_list: 'yes', released_by: 'saved_list'});
    metrics.mark('request_start');
    jest.advanceTimersByTime(0);

    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    expect(lastTrace().metrics.batch_reads).toBe(1);
    expect(lastTrace().attributes).toMatchObject({
      saved_list: 'yes',
      released_by: 'saved_list',
    });
  });

  it('does not end a newer open on the avatars of an older one', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.mark('avatars_loaded');
    metrics.end();
    metrics.start('tab');
    metrics.mark('rows_committed');
    jest.advanceTimersByTime(0);
    // The first open was recorded; the second is still running.
    expect(mockRecordTrace).toHaveBeenCalledTimes(1);
    metrics.end();
    expect(mockRecordTrace).toHaveBeenCalledTimes(2);
  });

  it('ignores a request_end that has no read of this open waiting', () => {
    const metrics = load();
    metrics.start('tab');
    // A read left over from the previous open settles first.
    metrics.mark('request_end');
    jest.advanceTimersByTime(50);
    metrics.mark('request_start');
    jest.advanceTimersByTime(100);
    metrics.mark('request_end');
    metrics.mark('rows_committed');
    metrics.end();
    expect(lastTrace().metrics).toMatchObject({
      batch_reads: 1,
      tap_to_request_ms: 50,
      request_ms: 100,
    });
  });

  it('reads the connection type NetInfo pushed, without asking for it', () => {
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.end();
    expect(lastTrace().attributes.network).toBe('cellular');
    expect(mockAddEventListener).toHaveBeenCalledTimes(1);

    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.end();
    // One listener for the app run, not one per open.
    expect(mockAddEventListener).toHaveBeenCalledTimes(1);
  });

  it('leaves the connection type out until NetInfo has pushed one', () => {
    mockAddEventListener.mockImplementation(() => () => {});
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    metrics.end();
    expect(lastTrace().attributes).not.toHaveProperty('network');
  });

  it('never throws, whatever fails underneath', () => {
    mockAddEventListener.mockImplementation(() => {
      throw new Error('NetInfo is gone');
    });
    mockRecordTrace.mockImplementationOnce(() => {
      throw new Error('Performance is gone');
    });
    const metrics = load();
    expect(() => {
      metrics.start('tab');
      metrics.mark('request_start');
      metrics.setAttributes({friends: 1});
      metrics.end();
    }).not.toThrow();
  });

  it('reports a rejected trace without throwing', async () => {
    mockRecordTrace.mockRejectedValueOnce(new Error('rejected'));
    const metrics = load();
    metrics.start('tab');
    metrics.mark('rows_committed');
    expect(() => metrics.end()).not.toThrow();
    await Promise.resolve();
  });
});

describe('FriendsOpenMetrics (web)', () => {
  it('is a no-op that never throws', () => {
    // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports
    const web = (
      require('@libs/FriendsOpenMetrics/index') as {
        default: FriendsOpenMetricsType;
      }
    ).default;
    expect(() => {
      web.start('tab');
      web.mark('rows_committed');
      web.setAttributes({friends: 1});
      web.end();
    }).not.toThrow();
  });
});
