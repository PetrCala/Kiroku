import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getSessionEntries} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {getTimeOfDay, setTimeOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import type {RecapDraft, RecapQuestion} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import type {RecapGroup, RecapHour, RecapNight, RecapPlan} from './types';

const {
  GROUP_WINDOW,
  LINE_MAX_NAMED_HOURS,
  LINE_MIN_HOURS,
  MAX_AFTER_LAST_DRINK,
  MAX_GAPS,
  MIN_GAP,
  PACE,
} = CONST.MORNING_RECAP;

const HOUR = 60 * 60 * 1000;

/** `entries` in groups, each with the drinks close to its first one. */
function getRecapGroups(entries: SessionEntryWithId[]): RecapGroup[] {
  const groups: RecapGroup[] = [];
  entries.forEach(entry => {
    const group = groups.at(-1);
    if (group && entry.ts - group.from <= GROUP_WINDOW) {
      group.to = entry.ts;
      group.entries.push(entry);
      group.drinkCount += entry.count;
      return;
    }
    groups.push({
      from: entry.ts,
      to: entry.ts,
      entries: [entry],
      drinkCount: entry.count,
    });
  });
  return groups;
}

/** From the last drink of each group to the first of the next. */
function getGaps(groups: RecapGroup[]) {
  return groups.slice(1).map((next, index) => {
    const from = groups[index].to;
    return {from, to: next.from, length: next.from - from, next};
  });
}

/** The longest quiet stretches, in the order of the night, and what came last. */
function getQuestions(groups: RecapGroup[], last: Timestamp): RecapQuestion[] {
  const gaps = getGaps(groups)
    .filter(({length}) => length >= MIN_GAP)
    .sort((a, b) => b.length - a.length || a.from - b.from)
    .slice(0, MAX_GAPS)
    .sort((a, b) => a.from - b.from)
    .map(({from, to}): RecapQuestion => ({type: 'gap', from, to}));
  return [...gaps, {type: 'after', from: last}];
}

/**
 * How fast the night went: the time between groups, without the stretches that
 * are asked about, over the number of drinks that came after each.
 */
function getPace(groups: RecapGroup[], drinkCount: number): number {
  const gaps = getGaps(groups).filter(({length}) => length < MIN_GAP);
  if (drinkCount < PACE.MIN_DRINKS || gaps.length === 0) {
    return PACE.DEFAULT;
  }
  const time = gaps.reduce((sum, {length}) => sum + length, 0);
  const drinks = gaps.reduce((sum, {next}) => sum + next.drinkCount, 0);
  const measured = time / drinks;
  if (measured < PACE.MIN_MEASURED) {
    return PACE.DEFAULT;
  }
  return Math.min(PACE.MAX, Math.max(PACE.MIN, measured));
}

/**
 * The line of the night. It has room for as far as an added drink can go, so
 * it never grows under the user's finger.
 */
function getLine(
  first: Timestamp,
  last: Timestamp,
  timezone: SelectedTimezone,
): RecapPlan['line'] {
  let from = setTimeOfDay(
    first,
    timezone,
    getTimeOfDay(first, timezone).hours,
    0,
  );
  // The hour the clock shows twice: `setTimeOfDay` answers with the first one.
  from += Math.floor((first - from) / HOUR) * HOUR;
  const hourCount = Math.max(
    LINE_MIN_HOURS,
    Math.ceil((last + MAX_AFTER_LAST_DRINK - from) / HOUR),
  );
  const step = hourCount > LINE_MAX_NAMED_HOURS ? 2 : 1;
  const hours = Array.from({length: hourCount + 1}, (_, index): RecapHour => ({
    ts: from + index * HOUR,
    isNamed: index % step === 0,
  }));
  return {from, to: from + hourCount * HOUR, hours};
}

/**
 * The night's drinks, by time, without those of the recap itself. A save cut
 * short has put some of them in the session already.
 */
function getLoggedEntries(
  night: RecapNight,
  draft: Pick<RecapDraft, 'added' | 'takenBack'> | undefined,
): SessionEntryWithId[] {
  const fromRecap = new Set([
    ...(draft?.added ?? []).map(({id}) => id),
    ...(draft?.takenBack ?? []),
  ]);
  return getSessionEntries(night).filter(({id}) => !fromRecap.has(id));
}

/**
 * What the recap shows and asks about a night (docs/morning-recap.md, 4).
 * `undefined` when nothing is logged in it.
 */
function planRecap(
  night: RecapNight,
  draft: Pick<RecapDraft, 'added' | 'takenBack'> | undefined,
): RecapPlan | undefined {
  const entries = getLoggedEntries(night, draft);
  const first = entries.at(0);
  const last = entries.at(-1);
  if (!first || !last) {
    return undefined;
  }
  const timezone = getSessionTimezone(night);
  const groups = getRecapGroups(entries);
  const drinkCount = groups.reduce((sum, group) => sum + group.drinkCount, 0);
  return {
    sessionId: night.id,
    timezone,
    startTime: night.start_time,
    lastDrinkTime: last.ts,
    groups,
    drinkCount,
    questions: getQuestions(groups, last.ts),
    pace: getPace(groups, drinkCount),
    line: getLine(first.ts, last.ts, timezone),
  };
}

export {getLoggedEntries, getRecapGroups, planRecap};
