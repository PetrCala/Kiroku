/**
 * Turns raw production data into the reduced copy the other commands read:
 * hashed ids, dates, counts and flags. Everything else is dropped here, in
 * memory. What to keep is always named, never what to drop, so a field added to
 * the database later stays out by itself.
 */
import {createHash} from 'node:crypto';
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import {EXPERIMENT_ID, experimentBucket, parseEntry} from './entry.mjs';
import {compileRules, countsFrom} from './rules.mjs';
/* eslint-enable import/extensions */

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DEFAULT_TIMEZONE = 'Europe/Prague';
/** Older creation times can't be right: the app didn't exist. */
const FIRST_SESSION = Date.UTC(2022, 11, 1);
/** A date before this, or a session with more drinks, is a broken record. */
const FIRST_DATE = Date.UTC(2000, 0, 1);
const MOST_DRINKS = 1000;
/** The server's write log starts here and keeps this many entries a person. */
const LOG_START = Date.UTC(2026, 5, 5);
const LOG_KEEPS = 500;
const PUSH_ID = /^-[A-Za-z0-9_-]{19}$/;
const PUSH_CHARS =
  '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
const UID = /^[A-Za-z0-9]{28}$/;
const FLAG_NAME = /^[A-Z][A-Z0-9_]{0,59}$/;
const CACHED_SESSIONS = 'cachedDrinkingSessions';

/** The shortened hash the server writes in its request and event lines. */
function hashUid(uid) {
  return createHash('sha256').update(uid).digest('hex').slice(0, 12);
}

const toMinute = ms => Math.floor(ms / MINUTE);
const isTime = value => typeof value === 'number' && Number.isFinite(value);
/** A time that can be right. A clock may run ahead by up to a day. */
const isPlausible = (value, now) =>
  isTime(value) && value >= FIRST_DATE && value <= now + DAY;
/** The items of a stored object or list, and none of anything else. */
const itemsOf = value =>
  value && typeof value === 'object' ? Object.entries(value) : [];

/**
 * When a session was created, from its id: the first eight characters of a push
 * id are the device's clock. Null when the id isn't one the app makes.
 */
function createdAt(id, now) {
  if (!PUSH_ID.test(id)) {
    return null;
  }
  const time = [...id.slice(0, 8)].reduce(
    (sum, char) => sum * 64 + PUSH_CHARS.indexOf(char),
    0,
  );
  return time < FIRST_SESSION || time > now + DAY ? null : time;
}

const formats = new Map();
function formatFor(timezone) {
  let format = formats.get(timezone);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch {
      format = formatFor(DEFAULT_TIMEZONE);
    }
    formats.set(timezone, format);
  }
  return format;
}

/** The calendar day at `ms` in a time zone, as days since 1970. */
function localDay(ms, timezone) {
  const parts = Object.fromEntries(
    formatFor(timezone || DEFAULT_TIMEZONE)
      .formatToParts(new Date(ms))
      .map(({type, value}) => [type, value]),
  );
  return Math.round(
    Date.parse(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`) / DAY,
  );
}

/**
 * How many drinks a session holds, by the rule of the app's
 * `getSessionEntries`: schema 2 keeps them in `entries`, without the deleted
 * ones, and older sessions in `drinks[time][type]`.
 */
function countDrinks(session) {
  const positive = value =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? value
      : 0;
  if (session.schema_version === 2) {
    return Object.values(session.entries ?? {}).reduce(
      (sum, entry) =>
        entry && entry.deleted !== true && isTime(entry.ts)
          ? sum + positive(entry.count)
          : sum,
      0,
    );
  }
  return Object.entries(session.drinks ?? {}).reduce(
    (sum, [time, bucket]) =>
      Number.isFinite(Number(time)) && bucket && typeof bucket === 'object'
        ? sum +
          Object.values(bucket).reduce(
            (inner, value) =>
              inner +
              positive(
                value && typeof value === 'object' ? value.count : value,
              ),
            0,
          )
        : sum,
    0,
  );
}

/**
 * One session: when it was logged, which night it's about, how much. A string
 * instead says why it can't be used. One record that makes no sense must not
 * stop the pull, and must not cost its owner their other sessions.
 */
function reduceSession(id, session, {signup, profileTimezone, now}) {
  const minted = createdAt(id, now);
  if (minted === null) {
    return 'oddSessionId';
  }
  if (!session || typeof session !== 'object') {
    return 'unreadable';
  }
  const start = isTime(session.start_time) ? session.start_time : minted;
  const drinks = countDrinks(session);
  if (!isPlausible(start, now) || !(drinks <= MOST_DRINKS)) {
    return 'unreadable';
  }
  // Early history got new ids in June 2026. An id made over a year after the
  // night says when it was moved, not when somebody logged it.
  const known = minted - start <= 365 * DAY;
  const kind = session.type ?? session.session_type;
  const timezone = session.timezone || profileTimezone;
  const reduced = {
    at: toMinute(known ? minted : Math.max(start, signup ?? 0)),
    // Hours before 06:00 belong to the night before. Sessions entered
    // afterwards carry a date and no time, so theirs is taken as it is.
    night: localDay(kind === 'live' ? start - 6 * HOUR : start, timezone),
    drinks,
  };
  if (kind === 'live' || kind === 'edit') {
    reduced.kind = kind === 'live' ? 'live' : 'past';
  }
  if (kind === 'edit' && known) {
    reduced.delay = localDay(minted, timezone) - localDay(start, timezone);
  }
  return reduced;
}

/** The sessions one entry of the server's write log deleted. */
function countDeletes(entry) {
  let updates = entry?.data;
  if (typeof updates === 'string') {
    try {
      updates = JSON.parse(updates);
    } catch {
      return 0;
    }
  }
  if (!updates || typeof updates !== 'object') {
    return 0;
  }
  let deletes = 0;
  for (const update of Object.values(updates)) {
    if (update?.key === CACHED_SESSIONS) {
      if (update.value === undefined) {
        // Until 2026-12-11 the log lost its nulls, so a delete came out empty.
        deletes += 1;
      } else {
        for (const sessions of Object.values(update.value ?? {})) {
          deletes += Object.values(sessions ?? {}).filter(
            session => session === null,
          ).length;
        }
      }
    }
  }
  return deletes;
}

/** The two sides of an address, in lowercase. Without an @ it's all name. */
function splitAddress(email) {
  const address = String(email ?? '').toLowerCase();
  const at = address.lastIndexOf('@');
  return at < 0
    ? {addressName: address, addressDomain: ''}
    : {
        addressName: address.slice(0, at),
        addressDomain: address.slice(at + 1),
      };
}

/** Everything a rule can ask about an account: FACTS in rules.mjs. */
function factsOf(p) {
  const lastLogged = p.sessions.reduce((max, {at}) => Math.max(max, at), 0);
  const heard = Math.max(p.lastOnline ?? 0, lastLogged * MINUTE);
  return {
    ...p.identity,
    signedUp: p.signup,
    timezone: p.timezone,
    acceptedTerms: !!p.terms,
    admin: !!p.admin,
    sessions: p.stored ?? 0,
    heardFor: Math.max(0, heard - p.signup) / MINUTE,
  };
}

// ---- product events ---------------------------------------------------------
const oneOf = (...allowed) => ({
  test: value => typeof value === 'string' && allowed.includes(value),
});
const whole = (from, to) => ({
  test: value => Number.isInteger(value) && value >= from && value <= to,
});
/** The closed list of docs/experiments.md section 3.1. */
const EVENTS = {
  experiment_exposed: {
    flag: FLAG_NAME,
    experiment: EXPERIMENT_ID,
    group: oneOf('control', 'treatment'),
  },
  app_opened: {start: oneOf('cold', 'resume')},
  tab_viewed: {tab: oneOf('home', 'friends', 'statistics', 'settings')},
  logging_opened: {mode: oneOf('live', 'past')},
  logging_first_drink: {mode: oneOf('live', 'past'), seconds: whole(0, 3600)},
  logging_finished: {
    mode: oneOf('live', 'past'),
    outcome: oneOf('saved', 'discarded'),
    seconds: whole(0, 86400),
  },
};
const PLATFORM = oneOf('ios', 'android', 'web');
const INSTALL = oneOf('store', 'internal', 'adhoc', 'dev');
const APP_VERSION = /^\d{1,4}(\.\d{1,6}){0,3}(-\d{1,6})?$/;

/** One log line as an event, or null when it isn't on the list. */
function reduceEvent(line, now) {
  const payload = line?.jsonPayload ?? {};
  const fields = Object.hasOwn(EVENTS, payload.event ?? '')
    ? EVENTS[payload.event]
    : null;
  const time =
    typeof payload.occurredAt === 'number'
      ? payload.occurredAt
      : Date.parse(payload.occurredAt ?? line?.timestamp);
  const props = Object.entries(fields ?? {}).map(([name, rule]) => [
    name,
    rule.test(payload.props?.[name]) ? payload.props[name] : undefined,
  ]);
  if (
    !fields ||
    !isPlausible(time, now) ||
    props.some(([, value]) => value === undefined)
  ) {
    return null;
  }
  const keep = (rule, value) => (rule.test(value) ? value : 'other');
  return {
    event: payload.event,
    at: toMinute(time),
    version: APP_VERSION.test(payload.appVersion ?? '')
      ? payload.appVersion
      : 'other',
    platform: keep(PLATFORM, payload.platform),
    install: keep(INSTALL, payload.install),
    ...Object.fromEntries(props),
    ...(typeof payload.groupMatches === 'boolean' && {
      matches: payload.groupMatches,
    }),
  };
}

// ---- putting it together ----------------------------------------------------
/**
 * Collects the raw sources one at a time, so that each can be thrown away
 * before the next arrives. Add `users` and `accounts` before `sessions`: a
 * session needs its owner's time zone and sign-up. `rules` says who is left out,
 * and without all of them there is no reducer.
 */
function createReducer({env, now, rules: rawRules, experimentIds = []}) {
  const rules = compileRules(rawRules);
  const people = new Map();
  const person = uid => {
    if (!people.has(uid)) {
      people.set(uid, {sessions: [], deletes: [], logFrom: LOG_START});
    }
    return people.get(uid);
  };
  const ids = new Set(experimentIds);
  const experiments = {};
  const malformed = [];
  const flags = {};
  const byHash = new Map();
  const seenEvents = new Set();
  const lines = {read: 0, repeated: 0, unknown: 0};
  // Sessions that were left out while their owner stayed.
  const skipped = {unreadable: 0, oddSessionId: 0};
  let eventInfo = null;

  return {
    addUsers(raw) {
      for (const [uid, user] of itemsOf(raw)) {
        const p = person(uid);
        const timezone = user?.timezone?.selected;
        p.admin = user?.role === 'admin';
        p.terms = !!user?.agreed_to_terms_at;
        p.timezone = typeof timezone === 'string' ? timezone : undefined;
      }
    },
    addAccounts(users) {
      for (const account of users.filter(user => user?.localId)) {
        const p = person(account.localId);
        const signup = Number(account.createdAt);
        p.signup = isPlausible(signup, now) ? signup : null;
        // Only the rules see these. They aren't kept.
        p.identity = {
          ...splitAddress(account.email),
          displayName: String(account.displayName ?? '').toLowerCase(),
          providers: (account.providerUserInfo ?? []).map(
            ({providerId}) => providerId,
          ),
        };
      }
    },
    addSessions(raw) {
      for (const [uid, sessions] of itemsOf(raw)) {
        const p = person(uid);
        const items = itemsOf(sessions);
        p.stored = items.length;
        // A phone with a wrong clock makes an id with a wrong time. Only a
        // script makes ids of another form.
        p.seeded = items.length > 0 && !items.some(([id]) => PUSH_ID.test(id));
        for (const [id, session] of items) {
          const result = reduceSession(id, session, {
            signup: p.signup,
            profileTimezone: p.timezone,
            now,
          });
          if (typeof result !== 'string') {
            p.sessions.push(result);
          } else if (!p.seeded) {
            skipped[result] += 1;
          }
        }
        p.sessions.sort((a, b) => a.at - b.at);
      }
    },
    addStatus(raw) {
      for (const [uid, status] of itemsOf(raw)) {
        if (isPlausible(status?.last_online, now)) {
          person(uid).lastOnline = status.last_online;
        }
      }
    },
    addUpdateLog(raw) {
      for (const [uid, log] of itemsOf(raw)) {
        const p = person(uid);
        const entries = itemsOf(log)
          .map(([, entry]) => entry)
          .filter(entry => isPlausible(entry?.ts, now));
        for (const entry of entries) {
          for (let i = countDeletes(entry); i > 0; i -= 1) {
            p.deletes.push(toMinute(entry.ts));
          }
        }
        if (entries.length >= LOG_KEEPS - 1) {
          p.logFrom = entries.reduce((min, e) => Math.min(min, e.ts), now);
        }
      }
    },
    addConfig(rawExperiments, rawFlags) {
      for (const [flag, raw] of Object.entries(rawExperiments ?? {})) {
        if (FLAG_NAME.test(flag)) {
          const {entry} = parseEntry(raw);
          if (entry) {
            experiments[flag] = entry;
            ids.add(entry.id);
          } else {
            malformed.push(flag);
          }
        }
      }
      for (const [flag, value] of Object.entries(rawFlags ?? {})) {
        if (FLAG_NAME.test(flag) && typeof value === 'boolean') {
          flags[flag] = value;
        }
      }
      return experiments;
    },
    addEvents(entries) {
      for (const line of entries) {
        const {eventId, uidHash} = line?.jsonPayload ?? {};
        lines.read += 1;
        const key = `${uidHash}:${eventId}`;
        const event = reduceEvent(line, now);
        if (eventId && seenEvents.has(key)) {
          lines.repeated += 1;
        } else if (!event || typeof uidHash !== 'string') {
          lines.unknown += 1;
        } else {
          seenEvents.add(key);
          byHash.set(uidHash, [...(byHash.get(uidHash) ?? []), event]);
        }
      }
    },
    /** `since` is null when events weren't asked for. */
    setEventSource(source, since) {
      eventInfo = {source, since: since === null ? null : toMinute(since)};
    },
    finish() {
      const left = {
        accounts: 0,
        noSignIn: 0,
        admin: 0,
        test: 0,
        seeded: 0,
        oddId: 0,
        robot: 0,
        robotSecond: 0,
      };
      const kept = [];
      const keptHashes = new Set();
      let accounts = 0;
      for (const [uid, p] of people) {
        const hash = hashUid(uid);
        if (!p.signup) {
          // A profile or a session whose account is gone.
          left.noSignIn += 1;
        } else {
          accounts += 1;
          const facts = factsOf(p);
          const reasons = {
            admin: p.admin,
            test: rules.test.fits(facts),
            seeded: p.seeded,
            oddId: !UID.test(uid),
          };
          const ours = Object.values(reasons).some(Boolean);
          // These two only count somebody with none of the reasons above.
          const robot = !ours && rules.robot.fits(facts);
          const robotSecond = !ours && !robot && rules.robotSecond.fits(facts);
          if (ours || robot || robotSecond) {
            left.accounts += 1;
            left.robot += robot ? 1 : 0;
            left.robotSecond += robotSecond ? 1 : 0;
            for (const [reason, applies] of Object.entries(reasons)) {
              left[reason] += applies ? 1 : 0;
            }
          } else {
            keptHashes.add(hash);
            const signup = toMinute(p.signup);
            const from = countsFrom(rules, facts, {
              signup,
              sessions: p.sessions,
            });
            kept.push({
              id: hash,
              signup,
              ...(p.lastOnline && {seen: Math.floor(p.lastOnline / DAY)}),
              // An experiment that started before this leaves them out.
              ...(from !== undefined && {countsFrom: from}),
              buckets: Object.fromEntries(
                [...ids].map(id => [id, experimentBucket(id, uid)]),
              ),
              sessions: p.sessions,
              deletes: p.deletes.sort((a, b) => a - b),
              logFrom: toMinute(p.logFrom),
              events: (byHash.get(hash) ?? []).sort((a, b) => a.at - b.at),
            });
          }
        }
      }
      // Sorted by hash, so the order says nothing about who signed up when.
      kept.sort((a, b) => (a.id < b.id ? -1 : 1));
      const strangers = [...byHash.keys()].filter(h => !keptHashes.has(h));
      return {
        env,
        readAt: now,
        accounts,
        left,
        experiments,
        malformed,
        flags,
        skipped,
        ids: [...ids],
        events: {
          ...(eventInfo ?? {source: null, since: null}),
          ...lines,
          leftOut: strangers.reduce((n, h) => n + byHash.get(h).length, 0),
        },
        people: kept,
      };
    },
  };
}

export {EVENTS, countDrinks, createReducer, createdAt, hashUid, localDay};
