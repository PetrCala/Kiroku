/**
 * @jest-environment node
 */
import HttpsError from '@libs/Errors/HttpsError';
import {getSessionErrorKind} from '@libs/SessionErrorKind';
import CONST from '@src/CONST';

function httpsError(status: number): HttpsError {
  return new HttpsError({message: 'Failed', status: String(status)});
}

describe('getSessionErrorKind', () => {
  it.each([
    [404, 'not_found'],
    [403, 'unable'],
    [409, 'conflict'],
    [428, 'needs_friendship'],
    [429, 'rate_limited'],
    [500, 'unknown'],
    [502, 'unknown'],
    [400, 'unknown'],
    [460, 'permission'],
    [422, 'unprocessable'],
  ])('maps status %s to %s', (status, kind) => {
    expect(getSessionErrorKind(httpsError(status))).toBe(kind);
  });

  it('reads a request that never got an answer as offline', () => {
    expect(
      getSessionErrorKind(
        new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH}),
      ),
    ).toBe('offline');
    expect(
      getSessionErrorKind(
        new HttpsError({
          message: CONST.ERROR.FAILED_TO_FETCH,
          title: 'Firebase ID token refresh timed out',
        }),
      ),
    ).toBe('offline');
    expect(
      getSessionErrorKind(new Error(CONST.ERROR.NETWORK_REQUEST_FAILED)),
    ).toBe('offline');
  });

  it('says unknown for anything it does not recognize', () => {
    expect(getSessionErrorKind(new Error('boom'))).toBe('unknown');
    expect(getSessionErrorKind(undefined)).toBe('unknown');
    expect(getSessionErrorKind('404')).toBe('unknown');
  });
});
