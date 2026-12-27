/** "Recap (test)": which sessions it takes and what time it pretends it is. */
import {
  canPreviewRecap,
  getPreviewNow,
  isPreviewBuild,
} from '@components/MorningRecap/recapPreview';
import {formatTime, getDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import {
  buildNight,
  PRAGUE,
  readTime,
  SAMPLE_NIGHTS,
  SATURDAY,
} from '../../utils/morningRecapNights';

describe('isPreviewBuild', () => {
  it('leaves out the builds from a store', () => {
    const {ADHOC, DEV, PROD, STAGING} = CONST.ENVIRONMENT;
    expect([DEV, ADHOC, STAGING].map(isPreviewBuild)).toEqual([
      true,
      true,
      true,
    ]);
    expect(isPreviewBuild(PROD)).toBe(false);
  });
});

describe('canPreviewRecap', () => {
  it('needs a drink, and all of them within 16 hours', () => {
    expect(canPreviewRecap(SAMPLE_NIGHTS.oneBeer.night)).toBe(true);
    expect(canPreviewRecap(undefined)).toBe(false);
    expect(canPreviewRecap({...SAMPLE_NIGHTS.oneBeer.night, entries: {}})).toBe(
      false,
    );
    const long = (last: string) =>
      buildNight({drinks: ['12:00 beer', `${SATURDAY} ${last} beer`]}).night;
    expect(canPreviewRecap(long('04:00'))).toBe(true);
    expect(canPreviewRecap(long('04:01'))).toBe(false);
  });
});

describe('getPreviewNow', () => {
  const {night} = SAMPLE_NIGHTS.fiveDrinks;
  const at = (time: string) => ({
    time: readTime(time, SATURDAY, PRAGUE),
    deviceTimezone: PRAGUE,
  });
  const show = (time: number) =>
    `${getDay(time, PRAGUE)} ${formatTime(time, PRAGUE)}`;

  it('is the real time the day after', () => {
    const now = at(`${SATURDAY} 14:20`);
    expect(getPreviewNow(night, now)).toBe(now);
  });

  it('is the morning after for an older session', () => {
    const {time} = getPreviewNow(night, at('2027-03-01 14:20'));
    expect(show(time)).toBe('2026-12-26 09:12');
  });

  it('is the next morning when the last drink was in the morning', () => {
    const late = buildNight({drinks: ['23:00 beer', '05:30 beer']}).night;
    const {time} = getPreviewNow(late, at('2027-03-01 14:20'));
    expect(show(time)).toBe('2026-12-27 09:12');
  });

  it('is the next morning for a session that is still going on', () => {
    const {time} = getPreviewNow(night, at(`${SATURDAY} 01:00`));
    expect(show(time)).toBe('2026-12-26 09:12');
  });
});
