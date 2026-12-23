/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API module the actions under test call */
/**
 * Whoever ends the friendship loses their own nearby card with the tap, and an
 * answer that was on its way doesn't bring it back, or bring it at all.
 */
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import {blockUser} from '@userActions/Block';
import {unfriend} from '@userActions/Friends';
import type {NearbyMatches} from '@src/types/onyx';

jest.mock('@libs/API', () => ({write: jest.fn()}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'petr'}}),
}));
jest.mock('@userActions/PushNotification', () => ({}));

const now = Date.now();
const answer: NearbyMatches = {
  kuba: {at: now, expires_at: now + 60_000, action: 'invite'},
  eva: {at: now, expires_at: now + 60_000, action: 'invite'},
};

beforeEach(() => MatchesStore.clearMatches());
afterAll(() => MatchesStore.clearMatches());

it.each([
  ['unfriending', unfriend, WRITE_COMMANDS.UNFRIEND],
  ['blocking', blockUser, WRITE_COMMANDS.BLOCK_USER],
])('%s takes the card away at once', (_name, end, command) => {
  MatchesStore.setMatches(answer);
  end('kuba');
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
  MatchesStore.setMatches(answer);
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
  expect(jest.mocked(API.write).mock.lastCall?.[0]).toBe(command);
});

it.each([
  ['unfriending', unfriend],
  ['blocking', blockUser],
])('%s before the list is here keeps the card away', (_name, end) => {
  end('kuba');
  MatchesStore.setMatches(answer);
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
});
