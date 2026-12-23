/**
 * Which accounts are left out as robots or as test accounts.
 *
 * This repository is public and those rules are not, so they are in a private
 * file and this only knows how to apply one. Keep it that way: nothing in here,
 * in a test or in the docs says what the file looks for.
 *
 * The file is data and never code. It has to hold every rule in RULES:
 *
 *   {"format": 1, "rules": {"robot": <rule>, "robotSecond": <rule>, "test": <rule>}}
 *
 * A rule is `{"all": [...]}` or `{"any": [...]}` over conditions, and a condition
 * is a fact, one operator, and `"not": true` to turn it around:
 *
 *   {"fact": "displayName", "contains": ["marmalade"], "not": true}
 *
 * A condition on something that isn't known about an account never fits, turned
 * around or not. With `"again": true` a rule is also asked as of an earlier
 * moment, see `countsFrom`.
 *
 * A rule that can't be read must never mean that fewer accounts are left out, so
 * whatever is odd about the file refuses all of it. What it says isn't repeated
 * in the message, which may end up in a public place.
 */
import fs from 'node:fs';

const FORMAT = 1;
const RULES = ['robot', 'robotSecond', 'test'];
const PATH_VARIABLE = 'PRODUCT_ANALYSIS_RULES';

/** Everything a rule can ask about: what the pull reads of an account. */
const FACTS = {
  /** When the account was made */
  signedUp: {type: 'time'},
  /** The ways of signing in it has, as Firebase names them */
  providers: {type: 'list'},
  /** The time zone of the profile */
  timezone: {type: 'text'},
  acceptedTerms: {type: 'yesNo'},
  admin: {type: 'yesNo'},
  /** How many sessions are stored for it */
  sessions: {type: 'number'},
  /** Minutes from sign-up to the last thing heard of it: online or logging */
  heardFor: {type: 'number'},
  /** The address up to its @, in lowercase */
  addressName: {type: 'text', lowercase: true},
  /** The address after its @, in lowercase */
  addressDomain: {type: 'text', lowercase: true},
  /** In lowercase */
  displayName: {type: 'text', lowercase: true},
};

const isObject = value =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isAmount = value => Number.isFinite(value) && value > 0;
/** A day as "2027-01-31". It begins at midnight UTC. */
const isDay = value =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
const isTexts = value =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(text => typeof text === 'string' && text.trim() !== '');

/** By the type of a fact: what an operator takes, and when it fits. */
const OPERATORS = {
  yesNo: {
    is: {
      takes: value => typeof value === 'boolean',
      fits: (fact, want) => fact === want,
    },
  },
  time: {
    from: {takes: isDay, fits: (fact, day) => fact >= Date.parse(day)},
    before: {takes: isDay, fits: (fact, day) => fact < Date.parse(day)},
  },
  number: {
    under: {takes: isAmount, fits: (fact, limit) => fact < limit},
    atLeast: {takes: isAmount, fits: (fact, limit) => fact >= limit},
  },
  text: {
    isOneOf: {takes: isTexts, fits: (fact, texts) => texts.includes(fact)},
    startsWith: {
      takes: isTexts,
      fits: (fact, texts) => texts.some(text => fact.startsWith(text)),
    },
    contains: {
      takes: isTexts,
      fits: (fact, texts) => texts.some(text => fact.includes(text)),
    },
    /** A run of the letters a to z with none of them before or after it. */
    hasWord: {
      takes: value =>
        isTexts(value) && value.every(word => /^[a-z]+$/.test(word)),
      fits: (fact, words) =>
        fact.split(/[^a-z]+/).some(word => words.includes(word)),
    },
  },
  list: {
    /** Nothing else is in the list. */
    onlyOf: {
      takes: isTexts,
      fits: (fact, texts) => fact.every(item => texts.includes(item)),
    },
    anyOf: {
      takes: isTexts,
      fits: (fact, texts) => fact.some(item => texts.includes(item)),
    },
  },
};

const isKnown = fact =>
  fact !== undefined && fact !== null && fact !== '' && fact.length !== 0;

/** A condition as a function of the facts, or what is wrong with it. */
function readCondition(raw) {
  if (!isObject(raw)) {
    return 'is not a condition';
  }
  const {fact, not = false, ...rest} = raw;
  if (typeof fact !== 'string' || !Object.hasOwn(FACTS, fact)) {
    return `asks about no known fact. There are: ${Object.keys(FACTS).join(', ')}`;
  }
  const {type, lowercase = false} = FACTS[fact];
  const operators = OPERATORS[type];
  const names = Object.keys(rest);
  if (names.length !== 1 || !Object.hasOwn(operators, names[0])) {
    return `needs exactly one operator that goes with ${fact}: ${Object.keys(operators).join(', ')}`;
  }
  const [name] = names;
  const {takes, fits} = operators[name];
  const want = rest[name];
  if (!takes(want)) {
    return `has a value that ${name} can't take`;
  }
  if (lowercase && want.some(text => text !== text.toLowerCase())) {
    return `has a value with capital letters, and ${fact} is in lowercase`;
  }
  if (typeof not !== 'boolean') {
    return 'has a "not" that is neither true nor false';
  }
  return facts => isKnown(facts[fact]) && fits(facts[fact], want) !== not;
}

/** A rule as `{fits, again}`. What is wrong with it goes to `problems`. */
function readRule(name, raw, problems) {
  if (!isObject(raw)) {
    problems.push(`${name} is missing`);
    return null;
  }
  const {again = false, ...rest} = raw;
  const [how, ...more] = Object.keys(rest);
  if (more.length || !['all', 'any'].includes(how)) {
    problems.push(`${name} needs either "all" or "any", and nothing else`);
    return null;
  }
  if (typeof again !== 'boolean') {
    problems.push(`${name} has an "again" that is neither true nor false`);
  }
  if (!Array.isArray(rest[how]) || !rest[how].length) {
    problems.push(`${name} has no conditions`);
    return null;
  }
  const conditions = rest[how].map(readCondition);
  conditions.forEach((condition, i) => {
    if (typeof condition === 'string') {
      problems.push(`condition ${i + 1} of ${name} ${condition}`);
    }
  });
  return {
    again,
    fits: facts =>
      how === 'all'
        ? conditions.every(condition => condition(facts))
        : conditions.some(condition => condition(facts)),
  };
}

const refuse = why =>
  new Error(
    `Refused, and nothing was read: the rules for which accounts to leave out can't be used. ${why}.`,
  );

/** What the file holds as rules that can be asked. Throws if any part is off. */
function compileRules(raw) {
  if (!isObject(raw) || raw.format !== FORMAT || !isObject(raw.rules)) {
    throw refuse(`They need "format": ${FORMAT} and "rules"`);
  }
  const problems = [
    ...Object.keys(raw).filter(key => !['format', 'rules'].includes(key)),
    ...Object.keys(raw.rules).filter(key => !RULES.includes(key)),
  ].length
    ? [`there is more in them than ${RULES.join(', ')}`]
    : [];
  const rules = Object.fromEntries(
    RULES.map(name => [
      name,
      readRule(
        name,
        Object.hasOwn(raw.rules, name) ? raw.rules[name] : undefined,
        problems,
      ),
    ]),
  );
  if (problems.length) {
    throw refuse(problems.join('; '));
  }
  return rules;
}

/**
 * The rules from the file at `asked`, or else at PRODUCT_ANALYSIS_RULES. There
 * is no usual place: a run without rules has to stop, not find old ones.
 */
function loadRules(asked, env = process.env) {
  const file = asked || env[PATH_VARIABLE];
  if (!file) {
    throw refuse(
      `They are private, because this repository is public. Ask Petr for the file and give its path with --rules <file> or in ${PATH_VARIABLE}`,
    );
  }
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw refuse(`There is no file to read at ${file}`);
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    // The error by itself quotes the file.
    throw refuse(`${file} is not JSON`);
  }
  // Of two entries with one name JSON.parse drops the first without a word.
  const plain = text.replace(/("(?:[^"\\]|\\.)*")|\s+/g, '$1');
  if (plain !== JSON.stringify(raw)) {
    throw refuse(
      `${file} has a name twice, or a text or number that isn't written the plain way`,
    );
  }
  compileRules(raw);
  return raw;
}

/**
 * From when on an account that no rule leaves out counts, for rules with
 * `again`: the minute of the session after which none of them fits any more.
 * Null when one still fits by the sessions alone, and undefined when none ever
 * did. An analysis that starts earlier leaves the account out, because what it
 * did later can be the doing of what is being analysed.
 *
 * `signup` and the `sessions`, oldest first, are in minutes. Only the sessions
 * go back in time: when somebody was last online is stored once.
 */
function countsFrom(rules, facts, {signup, sessions}) {
  const asked = Object.values(rules).filter(({again}) => again);
  for (let known = sessions.length; asked.length && known >= 0; known -= 1) {
    const then = {
      ...facts,
      sessions: known,
      heardFor: known ? Math.max(0, sessions[known - 1].at - signup) : 0,
    };
    if (asked.some(({fits}) => fits(then))) {
      return known === sessions.length ? null : sessions[known].at;
    }
  }
  return undefined;
}

export {FACTS, PATH_VARIABLE, RULES, compileRules, countsFrom, loadRules};
