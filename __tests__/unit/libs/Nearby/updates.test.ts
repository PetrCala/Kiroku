import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {
  getNearbyMatchesUpdate,
  isNearbyNudge,
  withoutNearbyUpdates,
} from '@libs/Nearby/updates';
import NearbyMatches from '@libs/Middleware/NearbyMatches';
import ONYXKEYS from '@src/ONYXKEYS';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';

const other: OnyxUpdate = {
  onyxMethod: Onyx.METHOD.MERGE,
  key: ONYXKEYS.PREFERENCES,
  value: {nearby_enabled: true},
};
const matches = {
  kuba: {at: 1, expires_at: 2, action: 'invite'},
};
const nearby = {
  onyxMethod: Onyx.METHOD.SET,
  key: 'nearbyMatches',
  value: matches,
} as unknown as OnyxUpdate;

it('tells the nudge from other live updates', () => {
  expect(isNearbyNudge([other, nearby])).toBe(true);
  expect(isNearbyNudge([other])).toBe(false);
  expect(isNearbyNudge(undefined)).toBe(false);
});

it('takes the matches out and leaves the rest', () => {
  expect(withoutNearbyUpdates([other, nearby])).toEqual([other]);
  const untouched = [other];
  expect(withoutNearbyUpdates(untouched)).toBe(untouched);
});

it('reads an emptied list as no matches, and silence as nothing said', () => {
  expect(
    getNearbyMatchesUpdate([{...nearby, value: null} as OnyxUpdate]),
  ).toEqual({});
  expect(getNearbyMatchesUpdate([other])).toBeUndefined();
});

describe('the middleware', () => {
  const run = (response: Response | void) =>
    NearbyMatches(Promise.resolve(response), {} as Request, false);

  it('moves the matches out of what gets written to disk', async () => {
    const result = await run({jsonCode: 200, onyxData: [other, nearby]});
    expect(result).toEqual({
      jsonCode: 200,
      onyxData: [other],
      nearbyMatches: matches,
    });
  });

  it('leaves every other answer as it is', async () => {
    const response: Response = {jsonCode: 200, onyxData: [other]};
    await expect(run(response)).resolves.toBe(response);
    await expect(run(undefined)).resolves.toBeUndefined();
  });
});
