/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by the real shapes */

/**
 * The trail leaves the device with Crashlytics reports, so nothing outside its
 * fixed sets may come out of `libs/Trail`, whatever a caller hands it.
 */
import * as Trail from '@libs/Trail';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';

jest.mock('@libs/Firebase/FirebaseCrashlytics', () => ({
  __esModule: true,
  default: {logBreadcrumb: jest.fn(), recordNonFatal: jest.fn()},
}));

const logBreadcrumb = FirebaseCrashlytics.logBreadcrumb as jest.Mock;
const recordNonFatal = FirebaseCrashlytics.recordNonFatal as jest.Mock;

const SECRET = 'Petr drank 7 beers at home';

/** `add` as a caller that got past the types would call it. */
const addAnything = Trail.add as (event: unknown, fields?: unknown) => void;

beforeEach(() => {
  logBreadcrumb.mockReset();
  recordNonFatal.mockReset();
});

describe('a trail line', () => {
  it.each([
    'request_sent',
    'request_answered',
    'queue_stalled',
    'request_rejected',
    'update_skipped',
    'update_gap',
    'reconnect_catch_up',
    'bug_report',
  ] as const)('is one string for %s, with no custom keys', event => {
    Trail.add(event);

    expect(logBreadcrumb.mock.calls).toEqual([[`[Trail] ${event}`]]);
    expect(recordNonFatal).not.toHaveBeenCalled();
  });

  it('carries a known command and a status', () => {
    Trail.add('request_rejected', {command: 'UpdateSession', status: '400'});

    expect(logBreadcrumb.mock.calls).toEqual([
      ['[Trail] request_rejected command=UpdateSession status=400'],
    ]);
  });

  it.each([
    'connectivity_resumed',
    'realtime_or_auth_reconnected',
    'foreground',
  ] as const)('carries the reason %s', reason => {
    Trail.add('reconnect_catch_up', {reason});

    expect(logBreadcrumb.mock.calls).toEqual([
      [`[Trail] reconnect_catch_up reason=${reason}`],
    ]);
  });

  it.each([SECRET, '', 'updatesession', 'UpdateSession?note=x', 'constructor'])(
    'names the command %p unknown',
    command => {
      Trail.add('request_sent', {command});

      expect(logBreadcrumb.mock.calls).toEqual([
        ['[Trail] request_sent command=unknown'],
      ]);
    },
  );

  it.each([
    SECRET,
    'unableToRetry',
    '',
    null,
    undefined,
    NaN,
    4,
    40.5,
    1700000000000,
    {jsonCode: 400},
  ])('leaves out the status %p', status => {
    addAnything('request_answered', {status});

    expect(logBreadcrumb.mock.calls).toEqual([['[Trail] request_answered']]);
  });

  it('leaves out a reason outside the set and any other field', () => {
    addAnything('reconnect_catch_up', {
      reason: SECRET,
      text: SECRET,
      sessionID: 'abc123',
      error: new Error(SECRET),
    });

    expect(logBreadcrumb.mock.calls).toEqual([['[Trail] reconnect_catch_up']]);
  });

  it('is not written for an event outside the set', () => {
    addAnything(SECRET);

    expect(logBreadcrumb).not.toHaveBeenCalled();
  });
});

describe('a bug report', () => {
  it('records a non-fatal with a fixed name and nothing else', () => {
    Trail.bugReported();

    expect(logBreadcrumb.mock.calls).toEqual([['[Trail] bug_report']]);
    expect(recordNonFatal.mock.calls).toEqual([['[Trail] Bug report filed']]);
  });
});

describe('a write the server rejected', () => {
  it('is recorded once per command and status', () => {
    Trail.writeRejected('DeleteSession', '403');
    Trail.writeRejected('DeleteSession', '403');
    Trail.writeRejected('DeleteSession', '422');
    Trail.writeRejected('BlockUser', '403');

    expect(logBreadcrumb).toHaveBeenCalledTimes(4);
    expect(recordNonFatal.mock.calls).toEqual([
      [
        '[Trail] Write rejected by the server',
        {command: 'DeleteSession', status: '403'},
      ],
      [
        '[Trail] Write rejected by the server',
        {command: 'DeleteSession', status: '422'},
      ],
      [
        '[Trail] Write rejected by the server',
        {command: 'BlockUser', status: '403'},
      ],
    ]);
  });

  it('keeps an unknown command out of the non-fatal too', () => {
    Trail.writeRejected(SECRET, SECRET);

    expect(logBreadcrumb.mock.calls).toEqual([
      ['[Trail] request_rejected command=unknown'],
    ]);
    expect(recordNonFatal.mock.calls).toEqual([
      ['[Trail] Write rejected by the server', {command: 'unknown'}],
    ]);
  });
});

describe('when Crashlytics fails', () => {
  it('throws nothing at the caller', () => {
    const fail = () => {
      throw new Error('native');
    };
    logBreadcrumb.mockImplementation(fail);
    recordNonFatal.mockImplementation(fail);

    expect(() => {
      Trail.add('request_sent', {command: 'UpdateSession'});
      Trail.bugReported();
      Trail.writeRejected('UpdateSession', '400');
    }).not.toThrow();
  });
});
