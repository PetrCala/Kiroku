/**
 * How numbers are shown: small groups hidden, units spelled out. Both the text
 * and the `--json` output are built from these, so neither shows more.
 */
const MIN_CELL = 5;
const SMALL = '<5';
/** A cell that could be shown, hidden because it would give a small one away. */
const HELD_BACK = 'held back';

/** A count of people, or `<5`. Zero is shown: it's about nobody. */
function count(n) {
  return n > 0 && n < MIN_CELL ? SMALL : n;
}

/**
 * Whether a reader can work out number `i`. `ranges` is what they know of each
 * number, `[least, most]`, and `fits` says whether numbers in such ranges go
 * with the totals that are printed.
 */
function givenAway(ranges, i, fits) {
  const [least, most] = ranges[i];
  let possible = 0;
  for (let n = least; n <= most; n += 1) {
    possible += fits(ranges.map((r, j) => (j === i ? [n, n] : r))) ? 1 : 0;
  }
  return possible < 2;
}

const add = numbers => numbers.reduce((sum, n) => sum + n, 0);

/**
 * Small counts become `<5`, and as many of the next smallest are held back as it
 * takes for the totals not to give a small one away. When only zeros are left to
 * hide behind, they are held back as well, and in the end which one was small.
 * `spare` lists the positions that have to be shown whatever happens.
 */
function hide(counts, fits, spare = []) {
  const shown = counts.map(count);
  let heldFrom = MIN_CELL;
  const known = (cell, i) => {
    if (cell === SMALL) {
      return [1, MIN_CELL - 1];
    }
    return cell === HELD_BACK ? [heldFrom, Infinity] : [counts[i], counts[i]];
  };
  for (;;) {
    const ranges = shown.map(known);
    if (
      !shown.some((cell, i) => cell === SMALL && givenAway(ranges, i, fits))
    ) {
      return shown;
    }
    const left = shown
      .map((_, i) => i)
      .filter(i => shown[i] === counts[i] && !spare.includes(i))
      .sort((i, j) => counts[i] - counts[j]);
    const next = left.find(i => counts[i] > 0);
    if (next !== undefined) {
      shown[next] = HELD_BACK;
    } else if (left.length) {
      heldFrom = 0;
      left.forEach(i => {
        shown[i] = HELD_BACK;
      });
    } else {
      return shown.map(cell => (cell === SMALL ? HELD_BACK : cell));
    }
  }
}

/** The parts of a total that is printed, by `count`, or can be summed. */
function parts(counts, {spare} = {}) {
  const total = add(counts);
  const [least, most] =
    count(total) === SMALL ? [1, MIN_CELL - 1] : [total, total];
  return hide(
    counts,
    ranges =>
      add(ranges.map(([from]) => from)) <= most &&
      add(ranges.map(([, to]) => to)) >= least,
    spare,
  );
}

/**
 * `hits` out of `n` people, in whole percent. Under five people on either side
 * is said in words: "all but <5" would otherwise be read off the percentage.
 */
function rate(hits, n) {
  if (n === 0) {
    return '-';
  }
  if (n < MIN_CELL) {
    return SMALL;
  }
  if (hits > 0 && hits < MIN_CELL) {
    return `${SMALL} people`;
  }
  if (n - hits > 0 && n - hits < MIN_CELL) {
    return `all but ${SMALL}`;
  }
  return `${Math.round((100 * hits) / n)}%`;
}

/** Whether a yes (1) or no (0) would be a small number of people either way. */
function isFew(values) {
  const hits = add(values);
  return [hits, values.length - hits].some(n => count(n) === SMALL);
}

/** What a rate as it's printed says about the number behind it. */
function hitsKnown(text, {hits, n}) {
  switch (text) {
    case HELD_BACK:
      return [0, n];
    case SMALL:
      return [0, MIN_CELL - 1];
    case `${SMALL} people`:
      return [1, MIN_CELL - 1];
    case `all but ${SMALL}`:
      return [n - MIN_CELL + 1, n - 1];
    default:
      return [hits, hits];
  }
}

/**
 * Rates by group with the rate of everybody at the bottom, so that the bottom
 * one doesn't give a hidden one away: with 60%, 45% and 38% of all, the third is
 * a subtraction. `rows` holds `{hits, n}` for each group and column. `sizes` is
 * how each `n` is printed; where that's hidden, the rate is too. With
 * `wholeRows` a group is held back in every column, for columns that contain
 * each other.
 */
function ratesWithTotal(rows, sizes, {wholeRows = false} = {}) {
  const cells = rows.map((row, r) =>
    row.map(({hits, n}, c) =>
      sizes[r][c] === n ? rate(hits, n) : sizes[r][c],
    ),
  );
  const all = (rows[0] ?? []).map((_, c) => {
    const column = rows.map(row => row[c]);
    const sum = {
      hits: add(column.map(({hits}) => hits)),
      n: add(column.map(({n}) => n)),
    };
    const text = rate(sum.hits, sum.n);
    const [least, most] = hitsKnown(text, sum);
    const fits = ranges =>
      add(ranges.map(([from]) => from)) <= most &&
      add(ranges.map(([, to]) => to)) >= least;
    for (;;) {
      const texts = cells.map(row => row[c]);
      const ranges = texts.map((cell, r) => hitsKnown(cell, column[r]));
      if (
        !texts.some(
          (cell, r) => cell.includes(SMALL) && givenAway(ranges, r, fits),
        )
      ) {
        return text;
      }
      const next = column
        .map((_cell, r) => r)
        .filter(r => texts[r].endsWith('%'))
        .sort((r, q) => column[r].n - column[q].n)[0];
      if (next === undefined) {
        return HELD_BACK;
      }
      cells[next] = cells[next].map((cell, k) =>
        wholeRows || k === c ? HELD_BACK : cell,
      );
    }
  });
  return {cells, all};
}

/** A level: 61.3% for a share, 1.92 for a number. */
function level(value, unit) {
  if (unit === 'share') {
    return `${(100 * value).toFixed(1)}%`;
  }
  return Math.abs(value) >= 10 ? value.toFixed(1) : value.toFixed(2);
}

/** A difference with its sign: "+3.1 points" for a share, "-0.20" else. */
function change(value, unit, withUnit = true) {
  const text = unit === 'share' ? (100 * value).toFixed(1) : level(value, unit);
  // Rounding can leave a "-0.0".
  const plain = Number(text) === 0 ? text.replace('-', '') : text;
  const signed = Number(plain) > 0 ? `+${plain}` : plain;
  return unit === 'share' && withUnit ? `${signed} points` : signed;
}

function interval({lo, hi}, unit) {
  return lo === null
    ? 'no interval, because within a group everybody is the same'
    : `95% interval ${change(lo, unit, false)} to ${change(hi, unit)}`;
}

function pValue(p) {
  return p < 0.001 ? 'under 0.001' : p.toFixed(p < 0.01 ? 3 : 2);
}

/** Minutes since 1970 as a date. */
function day(minutes) {
  return new Date(minutes * 60000).toISOString().slice(0, 10);
}

/** Rows of cells as aligned text, the first column to the left. */
function table(rows, indent = 2) {
  const widths = rows[0].map((_, i) =>
    Math.max(...rows.map(row => String(row[i] ?? '').length)),
  );
  return rows.map(row =>
    `${' '.repeat(indent)}${row
      .map((cell, i) => {
        const text = String(cell ?? '');
        return i === 0 ? text.padEnd(widths[i]) : text.padStart(widths[i] + 2);
      })
      .join('')}`.trimEnd(),
  );
}

/** Text broken into lines of at most `width`, for the terminal. */
function wrap(text, indent = 2, width = 88) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length + 1 > width - indent) {
      lines.push(word);
    } else {
      lines[lines.length - 1] = last ? `${last} ${word}` : word;
    }
  }
  return lines.map(line => `${' '.repeat(indent)}${line}`);
}

const LEFT_OUT = {
  // The rules behind the first three are private, see rules.mjs.
  robot: 'robots',
  robotSecond: 'robots by the second rule',
  test: 'test accounts',
  admin: 'admins',
  seeded: 'seeded (no session with an id the app makes)',
  oddId: 'account ids of an unusual form',
};
/** Whoever is one of these is counted nowhere else. The rest can overlap. */
const ONE_REASON = ['robot', 'robotSecond'];

/** How many were left out for each reason, next to how many were in all. */
function reasonsLeftOut(left) {
  const reasons = Object.keys(LEFT_OUT);
  const counts = reasons.map(reason => left[reason]);
  const all = left.accounts;
  // Accounts with several reasons are counted under each. So those reasons
  // cover at least as many accounts as the largest of them has, and at most as
  // many as they have together.
  const fits = ranges => {
    const alone = ranges.filter((_, i) => ONE_REASON.includes(reasons[i]));
    const shared = ranges.filter((_, i) => !ONE_REASON.includes(reasons[i]));
    return (
      add(alone.map(([from]) => from)) +
        Math.max(...shared.map(([from]) => from)) <=
        all && add([...alone, ...shared].map(([, to]) => to)) >= all
    );
  };
  const shown =
    count(all) === all ? hide(counts, fits) : counts.map(n => count(n));
  return Object.fromEntries(reasons.map((reason, i) => [reason, shown[i]]));
}

/** Who is counted and who isn't: printed above every result. */
function describePeople(data) {
  const {left} = data;
  const [people, leftOut] = [data.people.length, left.accounts].map(count);
  return {
    env: data.env,
    readAt: new Date(data.readAt).toISOString(),
    // All accounts less one of the two would be the other.
    signInAccounts: [people, leftOut].includes(SMALL)
      ? HELD_BACK
      : data.accounts,
    people,
    leftOut: {
      accounts: leftOut,
      ...reasonsLeftOut(left),
      profilesWithoutAccount: count(left.noSignIn),
    },
  };
}

function formatPeople(who) {
  const all =
    who.signInAccounts === HELD_BACK
      ? ''
      : ` of ${who.signInAccounts} accounts`;
  const reasons = Object.entries(LEFT_OUT).map(
    ([reason, text]) => `${who.leftOut[reason]} ${text}`,
  );
  return [
    `Data: ${who.env}, read ${who.readAt.slice(0, 16).replace('T', ' ')} UTC`,
    ...wrap(
      `People: ${who.people}${all}. Left out: ${who.leftOut.accounts}, namely ${reasons.join(', ')}. One account can have several reasons.`,
      0,
    ),
  ];
}

/**
 * A report as JSON. An average with all of its digits is a fraction, and what it
 * was divided by can be a hidden number of people. Four digits are as good to
 * read and fit too many fractions to tell.
 */
function toJson(report) {
  return JSON.stringify(
    report,
    (_key, value) =>
      typeof value === 'number' && !Number.isInteger(value)
        ? Number(value.toPrecision(4))
        : value,
    2,
  );
}

export {
  HELD_BACK,
  MIN_CELL,
  SMALL,
  add,
  change,
  count,
  day,
  describePeople,
  formatPeople,
  interval,
  isFew,
  level,
  pValue,
  parts,
  rate,
  ratesWithTotal,
  table,
  toJson,
  wrap,
};
