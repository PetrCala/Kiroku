/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not actual call sites */
/* eslint-disable rulesdir/no-api-in-views -- this is a test that asserts on the mocked API.write, not a view */

import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as Report from '@userActions/Report';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    disconnect: jest.fn(),
    merge: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

jest.mock('@libs/API', () => ({write: jest.fn()}));

jest.mock('@libs/ErrorUtils', () => ({
  getMicroSecondOnyxErrorWithTranslationKey: (key: string) => ({
    '1700000000000000': key,
  }),
}));

const OTHER = 'friend-2';

const {ADD} = CONST.RED_BRICK_ROAD_PENDING_ACTION;

const mockedWrite = jest.mocked(API.write);

/** `merge privacyMetadata { reports: { [OTHER]: state } }` */
const reportState = (state: unknown) => ({
  onyxMethod: 'merge',
  key: ONYXKEYS.PRIVACY_METADATA,
  value: {reports: {[OTHER]: state}},
});

/** What every report records about how the write ends. */
const outcomeData = {
  optimisticData: [
    reportState({pendingAction: ADD, errors: null, isConfirmed: null}),
  ],
  successData: [reportState({pendingAction: null, isConfirmed: true})],
  failureData: [
    reportState({
      pendingAction: null,
      errors: {'1700000000000000': 'errors.user.couldNotReportUser.message'},
    }),
  ],
};

function lastWrite() {
  const call = mockedWrite.mock.calls.at(-1);
  return {command: call?.[0], params: call?.[1], onyxData: call?.[2]};
}

describe('Report actions', () => {
  beforeEach(() => jest.clearAllMocks());

  it('reportUser: forwards the reason + description and records the outcome', () => {
    Report.reportUser(
      OTHER,
      CONST.REPORT.REASON.HARASSMENT,
      'They keep messaging me.',
    );
    const {command, params, onyxData} = lastWrite();

    expect(command).toBe(WRITE_COMMANDS.REPORT_USER);
    // Reporter is derived server-side from auth — only the target, reason, and
    // optional description are sent.
    expect(params).toEqual({
      otherUserId: OTHER,
      reason: CONST.REPORT.REASON.HARASSMENT,
      description: 'They keep messaging me.',
    });
    // Reports are server-only/admin-reviewed: only the outcome is kept here.
    expect(onyxData).toEqual(outcomeData);
  });

  it('reportUser: omits the description when none is provided', () => {
    Report.reportUser(OTHER, CONST.REPORT.REASON.INAPPROPRIATE_NAME);
    const {command, params} = lastWrite();

    expect(command).toBe(WRITE_COMMANDS.REPORT_USER);
    expect(params).toEqual({
      otherUserId: OTHER,
      reason: CONST.REPORT.REASON.INAPPROPRIATE_NAME,
      description: undefined,
    });
  });

  it('reportUser: sends the session id when the report is about a session', () => {
    Report.reportUser(
      OTHER,
      CONST.REPORT.REASON.SESSION,
      'Not okay',
      undefined,
      'session-1',
    );
    const {command, params, onyxData} = lastWrite();

    expect(command).toBe(WRITE_COMMANDS.REPORT_USER);
    expect(params).toEqual({
      otherUserId: OTHER,
      reason: CONST.REPORT.REASON.SESSION,
      description: 'Not okay',
      sessionId: 'session-1',
    });
    expect(onyxData).toEqual(outcomeData);
  });
});
