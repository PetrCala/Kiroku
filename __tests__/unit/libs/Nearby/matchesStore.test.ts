import * as MatchesStore from '@libs/Nearby/matchesStore';
import type {NearbyMatch, NearbyMatches} from '@src/types/onyx';

const NOW = 1_790_000_000_000;
const MINUTE = 60 * 1000;

const match = (changes: Partial<NearbyMatch> = {}): NearbyMatch => ({
  at: NOW,
  expires_at: NOW + 60 * MINUTE,
  action: 'invite',
  ...changes,
});

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
  MatchesStore.clearMatches();
});

afterEach(() => {
  MatchesStore.clearMatches();
  jest.useRealTimers();
});

it('replaces everything with each answer', () => {
  MatchesStore.setMatches({kuba: match()});
  MatchesStore.setMatches({eva: match()});
  expect(MatchesStore.getMatches()).toEqual({eva: match()});
  MatchesStore.setMatches({});
  expect(MatchesStore.getMatches()).toEqual({});
});

it('gives the same object until something changes', () => {
  expect(MatchesStore.getMatches()).toBe(MatchesStore.getMatches());
  MatchesStore.setMatches({kuba: match()});
  expect(MatchesStore.getMatches()).toBe(MatchesStore.getMatches());
});

it('drops a match on time and says so', () => {
  const listener = jest.fn();
  MatchesStore.setMatches({
    kuba: match({expires_at: NOW + 10 * MINUTE}),
    eva: match({expires_at: NOW + 20 * MINUTE}),
  });
  const unsubscribe = MatchesStore.subscribe(listener);

  jest.advanceTimersByTime(10 * MINUTE - 1);
  expect(listener).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);

  jest.advanceTimersByTime(10 * MINUTE);
  expect(MatchesStore.getMatches()).toEqual({});
  unsubscribe();
});

it('never shows one that is over already', () => {
  MatchesStore.setMatches({kuba: match({expires_at: NOW})});
  expect(MatchesStore.getMatches()).toEqual({});
});

it('drops one that ran out while the phone slept through the timer', () => {
  MatchesStore.setMatches({kuba: match()});
  jest.setSystemTime(NOW + 61 * MINUTE);
  expect(MatchesStore.getMatches()).toEqual({});
});

it('skips what it does not understand', () => {
  MatchesStore.setMatches({
    kuba: match(),
    odd: {...match(), action: 'wave'},
    none: null,
  } as unknown as NearbyMatches);
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
});

it('does not let a late answer bring back one the user has answered', () => {
  MatchesStore.setMatches({kuba: match()});
  MatchesStore.answerMatch('kuba');
  expect(MatchesStore.getMatches()).toEqual({});
  MatchesStore.setMatches({kuba: match()});
  expect(MatchesStore.getMatches()).toEqual({});

  // Found again later, it's a new match.
  MatchesStore.setMatches({kuba: match({at: NOW + 1})});
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
});

it('covers one from before that is not here yet, and none from after', () => {
  const listener = jest.fn();
  const unsubscribe = MatchesStore.subscribe(listener);
  MatchesStore.answerMatch('kuba');
  MatchesStore.setMatches({kuba: match({at: NOW - MINUTE})});
  expect(MatchesStore.getMatches()).toEqual({});
  // Not even for a moment, or its banner would show.
  expect(listener).not.toHaveBeenCalled();

  MatchesStore.setMatches({kuba: match({at: NOW + 1})});
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
  unsubscribe();
});

it('covers one the user could see, though the clock here is behind', () => {
  MatchesStore.setMatches({kuba: match({at: NOW + MINUTE})});
  MatchesStore.answerMatch('kuba');
  MatchesStore.setMatches({kuba: match({at: NOW + MINUTE})});
  expect(MatchesStore.getMatches()).toEqual({});
});

it('puts an answered match back when the server refuses', () => {
  MatchesStore.setMatches({kuba: match()});
  const answer = MatchesStore.startAnswer('kuba');
  expect(MatchesStore.getMatches()).toEqual({});
  answer.takeBack();
  expect(MatchesStore.getMatches()).toEqual({kuba: match()});
});

it('puts back what the server listed last, also what came meanwhile', () => {
  MatchesStore.setMatches({kuba: match()});
  const toKuba = MatchesStore.startAnswer('kuba');
  const toEva = MatchesStore.startAnswer('eva');
  MatchesStore.setMatches({eva: match()});
  expect(MatchesStore.getMatches()).toEqual({});
  toKuba.takeBack();
  toEva.takeBack();
  expect(MatchesStore.getMatches()).toEqual({eva: match()});
});

it('puts nothing back once everything was cleared', () => {
  MatchesStore.setMatches({kuba: match()});
  const answer = MatchesStore.startAnswer('kuba');
  MatchesStore.clearMatches();
  answer.takeBack();
  expect(MatchesStore.getMatches()).toEqual({});
});

it('forgets with the matches what the user did about them', () => {
  MatchesStore.answerMatch('kuba');
  MatchesStore.clearMatches();
  MatchesStore.setMatches({kuba: match()});
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
});

it('knows which ones the server still has to put away', () => {
  const answer = MatchesStore.startAnswer('kuba');
  MatchesStore.setMatches({kuba: match(), eva: match()});
  // It may still turn out that nothing was answered.
  expect(MatchesStore.getFriendsToDismiss()).toEqual([]);
  answer.confirm();
  expect(MatchesStore.getFriendsToDismiss()).toEqual(['kuba']);

  const forgetDismissal = MatchesStore.noteDismissal('kuba');
  expect(MatchesStore.getFriendsToDismiss()).toEqual([]);
  forgetDismissal();
  expect(MatchesStore.getFriendsToDismiss()).toEqual(['kuba']);
  jest.setSystemTime(NOW + 60 * MINUTE);
  expect(MatchesStore.getFriendsToDismiss()).toEqual([]);
});

it('notes that the user asked', () => {
  MatchesStore.setMatches({kuba: match({action: 'ask'})});
  MatchesStore.markAsked('kuba');
  expect(MatchesStore.getMatches().kuba.asked_by_me).toBe(true);
  MatchesStore.markAsked('nobody');
  expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
});
