/**
 * The numbers of the recap's opening: what the clock shows on its way back,
 * when each mark on the line is reached, the count under the clock, and that
 * the last frame is the first screen. On neat nights and on real ones.
 */
import {getLineLayout, getLineWidth} from '@components/MorningRecap/lineLayout';
import {
  CALM_OPENING_MS,
  getLineOpening,
  getOpeningDawn,
  getOpeningFrame,
  getOpeningSky,
  getOpeningTimeline,
  OPENING_MS,
} from '@components/MorningRecap/openingTimeline';
import type {OpeningTimeline} from '@components/MorningRecap/openingTimeline';
import getLineModel from '@components/MorningRecap/recapLineModel';
import {getWalkNight, startWalk} from '@components/MorningRecap/recapWalk';
import {planRecap, recapEnd} from '@libs/MorningRecap';
import {formatTime} from '@libs/ZonedTime';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';
import type {SampleNight} from '../../utils/morningRecapNights';

const WIDTHS = [320, 375, 390, 500];

/** Nights that are less neat than the samples. */
const REAL_NIGHTS: Record<string, SampleNight> = {
  ...SAMPLE_NIGHTS,
  twelveGroups: buildNight({
    drinks: Array.from(
      {length: 12},
      (_, index) =>
        `${20 + Math.floor(index / 6)}:${String((index % 6) * 10 + 5).padStart(2, '0')} beer`,
    ),
  }),
  firstTwoClose: buildNight({
    drinks: ['20:00 beer', '20:03 wine', '21:40 beer', '23:10 beer'],
  }),
  openedADayLater: buildNight({
    drinks: ['19:35 beer', '20:15 beer', '23:50 strong_shot'],
    now: '2026-12-27 00:50',
  }),
  openedSoonAfter: buildNight({
    drinks: ['22:10 beer', '01:40 beer'],
    now: '2026-12-26 06:05',
  }),
  clocksGoBack: buildNight({
    day: '2026-10-24',
    drinks: ['22:00 beer', '23:30 beer', '2026-10-25 01:30 wine'],
    now: '2026-10-25 09:12',
  }),
  startsInTheRepeatedHour: buildNight({
    day: '2026-10-24',
    drinks: ['2026-10-25 02:30 beer', '2026-10-25 04:10 wine'],
    now: '2026-10-25 09:12',
  }),
  clocksGoForward: buildNight({
    day: '2026-03-28',
    drinks: ['22:00 beer', '23:30 beer', '2026-03-29 01:30 wine'],
    now: '2026-03-29 09:12',
  }),
  farFromHome: buildNight({
    drinks: ['19:35 beer', '21:10 wine', '23:50 beer'],
    deviceTimezone: 'Asia/Tokyo',
  }),
};

function build(
  {night, now}: SampleNight,
  width: number,
  isReducedMotion = false,
) {
  const plan = planRecap(night, undefined);
  if (!plan) {
    throw new Error('The sample night has drinks');
  }
  const model = getLineModel(
    plan,
    [],
    recapEnd(plan, []),
    startWalk(getWalkNight(plan)),
    now,
  );
  const layout = getLineLayout(model, getLineWidth(width), width);
  const timeline = getOpeningTimeline({
    model,
    layout,
    now: now.time,
    deviceTimezone: now.deviceTimezone,
    timezone: plan.timezone,
    isReducedMotion,
  });
  return {plan, model, layout, timeline};
}

/** A clock text as minutes of its day. */
function toMinutes(text: string): number {
  return Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
}

/** Every millisecond of the opening. */
function getFrames(timeline: OpeningTimeline) {
  return Array.from({length: timeline.duration + 1}, (_, time) =>
    getOpeningFrame(time, timeline),
  );
}

const CASES = Object.entries(REAL_NIGHTS).flatMap(([name, night]) =>
  WIDTHS.map(width => [name, width, night] as const),
);

describe('the opening of the prototype’s night', () => {
  const {timeline, layout} = build(SAMPLE_NIGHTS.fiveDrinks, 390);

  it('takes 1.9 seconds', () => {
    expect(OPENING_MS).toBe(1900);
    expect(timeline.duration).toBe(1900);
    expect(timeline.isCalm).toBe(false);
  });

  it('shows whole hours, then half hours and each drink’s own time', () => {
    // The list the prototype's `A.prep` makes for this night.
    expect(timeline.clockTexts).toEqual([
      '09:12',
      '09:00',
      '08:00',
      '07:00',
      '06:00',
      '05:00',
      '04:00',
      '03:00',
      '02:30',
      '02:00',
      '01:30',
      '01:00',
      '00:30',
      '23:50',
      '23:30',
      '22:55',
      '22:30',
      '22:00',
      '21:30',
      '21:00',
      '20:15',
      '20:00',
      '19:45',
      '19:40',
      '19:39',
      '19:38',
      '19:37',
      '19:35',
    ]);
  });

  it('reaches the line’s end and the drinks when the prototype does', () => {
    // `A.prep` of the prototype, run on this night.
    expect(Math.round(timeline.edge)).toBe(580);
    expect(timeline.hits.map(Math.round)).toEqual([1399, 1163, 1025, 821, 754]);
  });

  it('counts the drinks from the last one back', () => {
    expect(layout.logged).toHaveLength(5);
    expect(timeline.counts).toEqual([1, 2, 3, 4, 5]);
    expect(timeline.countStarts).toEqual([...timeline.hits].reverse());
    expect(timeline.isCounting).toBe(true);
  });

  it('turns the morning into the night once, as the line settles', () => {
    const at = (time: number) => getOpeningFrame(time, timeline);
    expect(at(300)).toMatchObject({kicker: 0, morning: 1, night: 0});
    expect(at(timeline.titleSwap - 30)).toMatchObject({morning: 0, night: 0});
    expect(at(timeline.titleSwap + 130)).toMatchObject({
      kicker: 1,
      morning: 0,
      night: 1,
    });
    expect(at(0).clock).toBeCloseTo(0.62);
    expect(at(1360).clock).toBe(1);
    expect(at(1400)).toMatchObject({landing: 0, landingRise: 8});
  });

  it('hands the line what it draws from', () => {
    const {fadeIn, rewind} = getLineOpening(timeline);
    expect(rewind).toMatchObject({
      duration: 1900,
      now: SAMPLE_NIGHTS.fiveDrinks.now.time,
      clockStep: 10,
      hits: timeline.hits,
    });
    expect(rewind?.clock).toHaveLength(191);
    expect(rewind?.clock.at(0)).toBe(timeline.now);
    expect(rewind?.clock.at(-1)).toBe(timeline.first);
    // The recap fades in as a whole. The line is there from the start.
    expect(fadeIn.end).toBeLessThanOrEqual(0);
  });
});

describe.each(CASES)('the opening of %s at %i', (_name, width, night) => {
  const {plan, layout, timeline} = build(night, width);
  const timezone = plan.timezone;
  const frames = getFrames(timeline);

  it('starts at the device’s time and ends at the first drink', () => {
    expect(timeline.duration).toBe(1900);
    expect(timeline.clockTexts.at(0)).toBe(
      formatTime(night.now.time, night.now.deviceTimezone),
    );
    expect(timeline.clockTexts.at(-1)).toBe(
      formatTime(plan.groups[0].from, timezone),
    );
    expect(timeline.clockStarts.at(0)).toBe(0);
    expect(timeline.clockTexts).toHaveLength(timeline.clockStarts.length);
  });

  it('never runs the clock forward or shows a time twice', () => {
    const {clockTexts, clockStarts} = timeline;
    // From the second text on they're all in the session's timezone.
    for (let index = 2; index < clockTexts.length; index++) {
      const before = toMinutes(clockTexts[index - 1]);
      const after = toMinutes(clockTexts[index]);
      // Only midnight takes it from a small number to a big one.
      const isBack = after < before || after - before > 12 * 60;
      expect([clockTexts[index - 1], clockTexts[index], isBack]).toEqual([
        clockTexts[index - 1],
        clockTexts[index],
        true,
      ]);
      expect(clockStarts[index]).toBeGreaterThan(clockStarts[index - 1]);
    }
    frames.forEach((frame, time) => {
      expect(frame.clockIndex).toBeGreaterThanOrEqual(
        frames[Math.max(0, time - 1)].clockIndex,
      );
    });
  });

  it('reaches every mark once, the last one first', () => {
    const {hits} = timeline;
    expect(hits).toHaveLength(layout.logged.length);
    hits.forEach((hit, index) => {
      expect(hit).toBeGreaterThanOrEqual(200);
      expect(hit).toBeLessThanOrEqual(1520);
      if (index > 0) {
        expect(hit).toBeLessThanOrEqual(hits[index - 1]);
      }
    });
    // The first mark has lit up well before the landing.
    expect(hits[0]).toBeLessThan(1500);
  });

  it('counts every drink, and only upwards', () => {
    const {counts, countStarts} = timeline;
    expect(counts.at(-1)).toBe(plan.drinkCount);
    expect(counts).toHaveLength(countStarts.length);
    for (let index = 1; index < counts.length; index++) {
      expect(counts[index]).toBeGreaterThan(counts[index - 1]);
      expect(countStarts[index]).toBeGreaterThan(countStarts[index - 1]);
    }
    expect(timeline.isCounting).toBe(layout.logged.length > 1);
    frames.forEach((frame, time) => {
      expect(frame.countIndex).toBeGreaterThanOrEqual(
        frames[Math.max(0, time - 1)].countIndex,
      );
    });
  });

  it('never shows the morning’s title and the night’s together', () => {
    frames.forEach((frame, time) => {
      const before = frames[Math.max(0, time - 1)];
      expect(frame.morning * frame.night).toBe(0);
      expect(frame.morning).toBeLessThanOrEqual(before.morning);
      expect(frame.night).toBeGreaterThanOrEqual(before.night);
      expect(frame.landing).toBeGreaterThanOrEqual(before.landing);
      expect(frame.count).toBeGreaterThanOrEqual(before.count);
    });
    // "This morning" can be read before it goes.
    expect(frames[220].morning).toBe(1);
  });

  it('ends as the first screen', () => {
    expect(frames.at(-1)).toEqual({
      kicker: 1,
      morning: 0,
      night: 1,
      clock: 1,
      clockIndex: timeline.clockTexts.length - 1,
      count: 1,
      countIndex: timeline.counts.length - 1,
      landing: 1,
      landingRise: 0,
    });
  });

  it('opens under the morning sky, which is gone when the night is told', () => {
    const sky = getOpeningSky(
      plan.groups[0].from,
      plan.line.to,
      night.now.time,
      false,
    );
    const dawn = Array.from({length: 1901}, (_, time) =>
      getOpeningDawn(time, sky),
    );
    expect(dawn[0]).toBe(1);
    expect(dawn[200]).toBe(1);
    dawn.forEach((value, time) => {
      expect(value).toBeLessThanOrEqual(dawn[Math.max(0, time - 1)]);
    });
    // By the time the night's name is there.
    expect(dawn[Math.ceil(timeline.titleSwap) + 130]).toBe(0);
    expect(dawn[1900]).toBe(0);
  });
});

describe('real nights', () => {
  it('waits where the clocks went back, so no time reads later', () => {
    const {timeline} = build(REAL_NIGHTS.clocksGoBack, 390);
    // 02:00 comes twice that night. The clock shows it once.
    expect(timeline.clockTexts.filter(text => text === '02:00')).toHaveLength(
      1,
    );
    expect(timeline.clockTexts).toContain('03:00');
    expect(timeline.clockTexts).toContain('01:30');
  });

  it('ends on the first drink also when that was in the hour that came twice', () => {
    const {timeline} = build(REAL_NIGHTS.startsInTheRepeatedHour, 390);
    expect(timeline.clockTexts.at(-1)).toBe('02:30');
    expect(timeline.clockTexts).not.toContain('02:00');
  });

  it('passes every hour tick of a recap opened a day later', () => {
    const {timeline, model} = build(REAL_NIGHTS.openedADayLater, 390);
    expect(model.hoursUntilNow.length).toBeGreaterThanOrEqual(20);
    expect(timeline.duration).toBe(1900);
    expect(timeline.edge).toBeLessThan(1520);
    expect(timeline.clockTexts.at(-1)).toBe('19:35');
  });

  it('lights marks that stand for several groups once', () => {
    const {timeline, layout} = build(REAL_NIGHTS.twelveGroups, 320);
    expect(layout.logged.length).toBeLessThan(12);
    expect(new Set(timeline.hits).size).toBe(timeline.hits.length);
    expect(timeline.counts.at(-1)).toBe(12);
    expect(timeline.counts).toHaveLength(layout.logged.length);
  });

  it('has nothing to count on a night with one mark', () => {
    [SAMPLE_NIGHTS.oneBeer, SAMPLE_NIGHTS.typedInAtOnce].forEach(night => {
      const {timeline, plan} = build(night, 390);
      expect(timeline.isCounting).toBe(false);
      expect(timeline.counts).toEqual([plan.drinkCount]);
      // Its line comes with the landing.
      expect(getOpeningFrame(1400, timeline).count).toBe(0);
      expect(getOpeningFrame(1900, timeline).count).toBe(1);
    });
  });

  it('lets "This morning" be read when the night ended shortly before', () => {
    const {timeline} = build(REAL_NIGHTS.openedSoonAfter, 390);
    expect(timeline.edge).toBeLessThan(440);
    expect(timeline.titleSwap).toBe(440);
  });
});

describe('the opening with reduced motion', () => {
  const {timeline, plan} = build(SAMPLE_NIGHTS.fiveDrinks, 390, true);

  it('takes 0.9 seconds and moves nothing', () => {
    expect(CALM_OPENING_MS).toBe(900);
    expect(timeline).toMatchObject({isCalm: true, duration: 900});
    getFrames(timeline).forEach(frame => {
      expect(frame.landingRise).toBe(0);
    });
    expect(getLineOpening(timeline)).toEqual({fadeIn: {start: 460, end: 760}});
  });

  it('shows this morning, then the first drink, and no count on the way', () => {
    expect(timeline.clockTexts).toEqual(['09:12', '19:35']);
    expect(timeline.counts).toEqual([plan.drinkCount]);
    const at = (time: number) => getOpeningFrame(time, timeline);
    expect(at(300)).toMatchObject({
      morning: 1,
      night: 0,
      clock: 1,
      clockIndex: 0,
      count: 0,
      landing: 0,
    });
    // The clock is gone while its text changes.
    expect(at(605)).toMatchObject({clock: 0, clockIndex: 0});
    expect(at(615)).toMatchObject({clock: 0, clockIndex: 1});
    expect(at(900)).toEqual({
      kicker: 1,
      morning: 0,
      night: 1,
      clock: 1,
      clockIndex: 1,
      count: 1,
      countIndex: 0,
      landing: 1,
      landingRise: 0,
    });
  });

  it('cross-fades the sky with the titles', () => {
    const sky = getOpeningSky(0, 0, 0, true);
    expect(getOpeningDawn(0, sky)).toBe(1);
    expect(getOpeningDawn(460, sky)).toBe(1);
    expect(getOpeningDawn(610, sky)).toBeCloseTo(0.5);
    expect(getOpeningDawn(760, sky)).toBe(0);
  });
});
