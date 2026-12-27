/**
 * The pure parts of the feed's one-time screen and of who sees new sessions
 * (docs/session-feed.md, 4.4 and 8.10): when Home shows the feed or the
 * screen, the default a new session starts with, and the made-up cards of the
 * screen's preview.
 */
import getFeedIntroSamples from '@components/FeedIntro/getFeedIntroSamples';
import getFeedIntroState from '@components/FeedIntro/getFeedIntroState';
import {differenceInCalendarDays} from 'date-fns';
import {getSessionNumbers} from '@libs/SessionNumbers';
import {getDefaultSessionVisibility} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import type {Preferences, SessionVisibility} from '@src/types/onyx';

const {FRIENDS, PRIVATE} = CONST.SESSION.VISIBILITY;

describe('getFeedIntroState', () => {
  it('shows neither the feed nor the screen with the flag off', () => {
    expect(getFeedIntroState(false, {})).toEqual({
      isFeedShown: false,
      isFeedIntroDue: false,
    });
    expect(getFeedIntroState(false, {feed_intro_seen_at: 1})).toEqual({
      isFeedShown: false,
      isFeedIntroDue: false,
    });
  });

  it('keeps the feed and holds the screen while preferences load', () => {
    expect(getFeedIntroState(true, undefined)).toEqual({
      isFeedShown: true,
      isFeedIntroDue: false,
    });
  });

  it('puts the screen before the feed for someone who has not seen it', () => {
    expect(getFeedIntroState(true, {})).toEqual({
      isFeedShown: false,
      isFeedIntroDue: true,
    });
  });

  it('shows the feed once the screen has been seen, on any device', () => {
    expect(
      getFeedIntroState(true, {feed_intro_seen_at: 1_765_000_000}),
    ).toEqual({isFeedShown: true, isFeedIntroDue: false});
  });
});

describe('getDefaultSessionVisibility', () => {
  it('is friends when nothing was chosen', () => {
    expect(getDefaultSessionVisibility(undefined)).toBe(FRIENDS);
    expect(getDefaultSessionVisibility({})).toBe(FRIENDS);
  });

  it('follows the choice', () => {
    expect(
      getDefaultSessionVisibility({default_session_visibility: PRIVATE}),
    ).toBe(PRIVATE);
    expect(
      getDefaultSessionVisibility({default_session_visibility: FRIENDS}),
    ).toBe(FRIENDS);
  });

  it('never reads an unknown value as private', () => {
    expect(
      getDefaultSessionVisibility({
        default_session_visibility: 'nobody',
      } as unknown as Preferences),
    ).toBe(FRIENDS);
  });
});

describe('getFeedIntroSamples', () => {
  // A Wednesday, as `useToday` gives it.
  const today = new Date(2026, 11, 16, 12).getTime();
  const samples = (visibility: SessionVisibility = FRIENDS) =>
    getFeedIntroSamples({
      userID: 'me',
      today,
      caption: 'Catching up after work',
      visibility,
    });

  it("is a friend's night with a caption, then one of the user's own", () => {
    const [friend, own] = samples();
    expect(friend.isOwn).toBe(false);
    expect(friend.ownerID).not.toBe('me');
    expect(friend.session.caption).toBe('Catching up after work');
    expect(own.isOwn).toBe(true);
    expect(own.ownerID).toBe('me');
    expect(own.session.caption).toBeUndefined();
  });

  it('puts them on the two days before today, newest first', () => {
    const [friend, own] = samples();
    expect(differenceInCalendarDays(today, friend.session.start_time)).toBe(1);
    expect(differenceInCalendarDays(today, own.session.start_time)).toBe(2);
  });

  it('marks the own card private while "Only you" is the answer', () => {
    expect(samples(PRIVATE)[1].session.visibility).toBe(PRIVATE);
    expect(samples(FRIENDS)[1].session.visibility).toBe(FRIENDS);
  });

  it('draws finished nights with drinks and a duration, and no photos', () => {
    // The preview counts in the user's own units; any table will do here.
    const preferences = {
      drinks_to_units: {beer: 1, wine: 1},
    } as unknown as Preferences;
    for (const item of samples()) {
      const numbers = getSessionNumbers(item.session, {
        preferences,
        palette: undefined,
        ownerID: item.ownerID,
        now: today,
      });
      expect(numbers.units).toBeGreaterThan(0);
      expect(numbers.isLive).toBe(false);
      expect(numbers.durationMs).toBeGreaterThan(0);
      expect(item.session.photos).toBeUndefined();
    }
  });
});
