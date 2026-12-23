/**
 * What is measured about one person. Every function takes a person from the
 * reduced copy and a period, and returns one number, or null when it can't be
 * known for them.
 *
 * Times are minutes since 1970. A week is seven times 24 hours counted from the
 * start of the period, not a calendar week, so every week holds each weekday
 * once.
 */
import {median} from './stats.mjs'; // eslint-disable-line import/extensions

const DAY = 24 * 60;
const WEEK = 7 * DAY;
/** Who counts as active: logged something in this many days. */
const ACTIVE_DAYS = 90;
/** How much of the past the results are adjusted for. */
const WEEKS_BEFORE = 12;

/** Sessions logged (created) from `from` up to `to`. */
function logged(person, from, to) {
  return person.sessions.filter(({at}) => at >= from && at < to);
}

/** Had an account at `time` and logged something in the 90 days before it. */
function activeAt(person, time) {
  return (
    person.signup < time &&
    logged(person, time - ACTIVE_DAYS * DAY, time).length > 0
  );
}

/**
 * Whether the account counts in an analysis that starts at `time`. For some the
 * pull worked out a moment from which they do (null for never), because what they
 * did after `time` can be the doing of an experiment that started then and must
 * not decide who is compared. The others always count.
 */
function countsAt({countsFrom}, time) {
  return countsFrom === undefined || (countsFrom !== null && countsFrom < time);
}

/** Share of the weeks in which at least one session was logged. */
function weeksLogged(person, from, weeks) {
  const hit = new Set(
    logged(person, from, from + weeks * WEEK).map(({at}) =>
      Math.floor((at - from) / WEEK),
    ),
  );
  return hit.size / weeks;
}

function sessionsPerWeek(person, from, weeks) {
  return logged(person, from, from + weeks * WEEK).length / weeks;
}

/** The end of a period: its last two weeks, or the last one of a short one. */
function endWeeks(weeks) {
  return weeks >= 4 ? 2 : 1;
}

/** 1 when something was logged at the end of the period, 0 when not. */
function stillLogging(person, from, weeks) {
  const to = from + weeks * WEEK;
  return logged(person, to - endWeeks(weeks) * WEEK, to).length > 0 ? 1 : 0;
}

/**
 * Sessions about a night of the period, logged before the period was over. By
 * the time of logging alone, somebody who enters last year's nights would look
 * like a heavy drinker this week. By the night alone, a result would change with
 * every old night entered after the end.
 */
function nightsOf(person, from, weeks) {
  const first = Math.floor(from / DAY);
  return logged(person, from, from + weeks * WEEK).filter(
    ({night}) => night >= first && night < first + weeks * 7,
  );
}

const drinksIn = sessions =>
  sessions.reduce((sum, {drinks}) => sum + drinks, 0);

function drinksPerWeek(person, from, weeks) {
  return drinksIn(nightsOf(person, from, weeks)) / weeks;
}

/**
 * Drinks in an average night with any, or null without one. Logging more of the
 * same evenings leaves it where it was.
 */
function drinksPerNight(person, from, weeks) {
  const sessions = nightsOf(person, from, weeks).filter(
    ({drinks}) => drinks > 0,
  );
  const nights = new Set(sessions.map(({night}) => night)).size;
  return nights ? drinksIn(sessions) / nights : null;
}

/**
 * Sessions deleted a week. The server keeps only the newest 500 changes of each
 * person, so the rate is over the part of the period it still remembers, and
 * null when that's under a week.
 */
function deletesPerWeek(person, from, weeks) {
  const to = from + weeks * WEEK;
  const start = Math.max(from, person.logFrom);
  if (to - start < WEEK) {
    return null;
  }
  return (
    person.deletes.filter(at => at >= start && at < to).length /
    ((to - start) / WEEK)
  );
}

function eventsOf(person, name, from, weeks) {
  return person.events.filter(
    ({event, at}) => event === name && at >= from && at < from + weeks * WEEK,
  );
}

/** This person's median time to the first drink, in seconds. */
function secondsToFirstDrink(person, from, weeks) {
  const seconds = eventsOf(person, 'logging_first_drink', from, weeks).map(
    event => event.seconds,
  );
  return seconds.length ? median(seconds) : null;
}

/** Share of the logging this person finished by throwing it away. */
function givenUp(person, from, weeks) {
  const finished = eventsOf(person, 'logging_finished', from, weeks);
  return finished.length
    ? finished.filter(({outcome}) => outcome === 'discarded').length /
        finished.length
    : null;
}

/**
 * What an experiment is judged by. The first one is the main one, and the only
 * one the verdict looks at.
 */
const OUTCOMES = {
  weeks_logged: {
    name: 'weeks with something logged',
    unit: 'share',
    measure: weeksLogged,
    before: weeksLogged,
  },
  sessions_per_week: {
    name: 'sessions logged per week',
    unit: 'number',
    measure: sessionsPerWeek,
    before: sessionsPerWeek,
  },
  still_logging: {
    name: 'still logging at the end',
    unit: 'share',
    yesNo: true,
    measure: stillLogging,
    before: weeksLogged,
  },
};

/** What must not get worse. For every one of them, higher is worse. */
const SAFETY = {
  first_drink: {
    name: 'time to the first drink (seconds)',
    unit: 'number',
    needsEvents: true,
    measure: secondsToFirstDrink,
  },
  given_up: {
    name: 'share of logging given up',
    unit: 'share',
    needsEvents: true,
    measure: givenUp,
  },
  deleted: {
    name: 'sessions deleted per week',
    unit: 'number',
    measure: deletesPerWeek,
  },
  drinks_per_night: {
    name: 'drinks per logged night',
    unit: 'number',
    measure: drinksPerNight,
    before: drinksPerNight,
    note: 'Only people who logged a night with drinks are in it. That comes after the start, so the change can decide who they are: if it only makes heavier or lighter evenings more likely to be logged, this moves and nobody drinks differently.',
  },
  drinks: {
    name: 'drinks per week',
    unit: 'number',
    // Not a check: more of the same evenings logged are more drinks a week.
    info: true,
    measure: drinksPerWeek,
    before: drinksPerWeek,
    note: 'Not a check, it decides nothing: somebody who logs more of the same evenings has more drinks per week without drinking more.',
  },
};

export {
  ACTIVE_DAYS,
  DAY,
  OUTCOMES,
  SAFETY,
  WEEK,
  WEEKS_BEFORE,
  activeAt,
  countsAt,
  endWeeks,
  logged,
  weeksLogged,
};
