import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getRecapGroups} from '@libs/MorningRecap/plan';
import {getSessionEntries} from '@libs/SessionEntries';
import {isSessionLive} from '@libs/SessionNumbers';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {getSessionReplayTimeline} from '.';
import type {SessionReplayPhoto, SessionReplayTimeline} from '.';

/**
 * Timed nights (docs/session-replay.md, 8): a session logged live, with its
 * drinks spread over the evening, plays in the night's own rhythm, shows a
 * clock while it plays and has a line of its own on its page. Everything a
 * timed night has more than a plain one is worked out here, once, from the
 * session and its numbers.
 */

const {GROW, MIN_GAP, TIMED_MAX_SPAN, TIMED_MIN_SPAN} = CONST.SESSION_REPLAY;

/** Drinks had close together, by the recap's rule: one mark on the line. */
type SessionNightGroup = {
  /** Its first drink, which is where it stands */
  ts: Timestamp;

  /** How many drinks it holds. Half a drink is half. */
  drinkCount: number;

  /** The type of its first drink */
  drinkKey: DrinkKey;
};

/** Where the night reached a level: its colour from `from` on. */
type SessionNightLevel = {
  from: Timestamp;
  color: string;
};

/** What a timed night has more than a plain one. Times are ms. */
type SessionNight = {
  /** The session's own. Every time of the night is told in it. */
  timezone: SelectedTimezone;

  /** The first drink and the last */
  first: Timestamp;
  last: Timestamp;

  /**
   * Where the night ends on its line: the session's end, or for one that's
   * running now, now or its latest photo. Never before the last drink, and
   * never more than `TIMED_MAX_SPAN` after the first.
   */
  end: Timestamp;

  /** In the order of the night. There are always at least two. */
  groups: SessionNightGroup[];

  /**
   * The colours of the levels the night reached, in its order: the colour of
   * each block of the strip, from the time of its drink on. Neighbours of one
   * colour are one level.
   */
  levels: SessionNightLevel[];
};

/** A photo on the top of a session's page, as a timed night sees it. */
type NightPhotoTime = {
  /** The photo's id */
  id: string;

  /**
   * The only time a photo has: when it was added (`added_at`). A photo added
   * while its session ran has it on the night.
   */
  ts: Timestamp;
};

type GetSessionNightOptions = {
  /** The session's owner, as `getSessionNumbers` had it */
  ownerID?: UserID;

  /** "Now", as `getSessionNumbers` had it */
  now: number;

  /**
   * When the photos on the top of the page were added. A running night reaches
   * at least its latest one. An ended night has its own end whatever they are.
   */
  photoTimes?: readonly Timestamp[];
};

/**
 * Where the night ends on its line. A session that ended has its end, one
 * that's running now has now, and one that was never ended has none. A drink
 * after the end moves it to the drink.
 *
 * A photo moves the end of a running night too. "Now" is when the page opened,
 * and a photo added while it's open is later than that. Its time is also the
 * server's, which may be ahead of the phone's.
 */
function getNightEnd(
  session: DrinkingSession,
  first: Timestamp,
  last: Timestamp,
  now: number,
  photoTimes: readonly Timestamp[],
): Timestamp {
  let end: number | undefined = session.end_time;
  if (session.ongoing) {
    end = isSessionLive(session, now)
      ? Math.max(now, ...photoTimes.filter(ts => Number.isFinite(ts)))
      : undefined;
  }
  const known = typeof end === 'number' && Number.isFinite(end) ? end : last;
  return Math.max(last, Math.min(known, first + TIMED_MAX_SPAN));
}

/** The levels of the night, from the strip's blocks and their times. */
function getNightLevels(numbers: SessionNumbers): SessionNightLevel[] {
  const {drinkBlocks, blockTimes} = numbers;
  if (blockTimes?.length !== drinkBlocks.length) {
    return [];
  }
  const levels: SessionNightLevel[] = [];
  drinkBlocks.forEach(({color}, index) => {
    const from = blockTimes.at(index);
    if (from === undefined || levels.at(-1)?.color === color) {
      return;
    }
    levels.push({from, color});
  });
  return levels;
}

/**
 * The timed night of a session, or `undefined` for a plain night: one entered
 * afterwards, typed in at once, or with too little spread to tell a rhythm.
 *
 * A night is timed when all of these hold:
 * - it was logged live, not entered afterwards, and has its start
 * - from its first drink to its last is at least `TIMED_MIN_SPAN` and at most
 *   `TIMED_MAX_SPAN`
 *
 * Its drinks are then at least two groups by the recap's rule, which the
 * section's marks stand for: a group holds only drinks within `GROUP_WINDOW`
 * (10 minutes) of its first, so a last drink 30 minutes after the first is in
 * another group. That's why the groups aren't counted here.
 *
 * Whatever its times are, a session that isn't read as timed is a plain night
 * and nothing more happens to it.
 *
 * @param numbers - the session's own, from `getSessionNumbers`: the level
 *   colours are those of its strip.
 */
function getSessionNight(
  session: DrinkingSession,
  numbers: SessionNumbers,
  {ownerID, now, photoTimes = []}: GetSessionNightOptions,
): SessionNight | undefined {
  if (
    session.type !== CONST.SESSION.TYPES.LIVE ||
    typeof session.start_time !== 'number' ||
    !Number.isFinite(session.start_time)
  ) {
    return undefined;
  }
  // Sorted by time, and only drinks with a time and a count.
  const entries = getSessionEntries(session, ownerID);
  const first = entries.at(0)?.ts;
  const last = entries.at(-1)?.ts;
  if (first === undefined || last === undefined) {
    return undefined;
  }
  const span = last - first;
  if (span < TIMED_MIN_SPAN || span > TIMED_MAX_SPAN) {
    return undefined;
  }
  const groups = getRecapGroups(entries);

  return {
    timezone: getSessionTimezone(session),
    first,
    last,
    end: getNightEnd(session, first, last, now, photoTimes),
    groups: groups.map(group => ({
      ts: group.from,
      drinkCount: group.drinkCount,
      drinkKey: group.entries[0].key,
    })),
    levels: getNightLevels(numbers),
  };
}

/**
 * When each block of a timed night starts to land, in ms into a play of
 * `duration`: in proportion to the blocks' times between the first and the
 * last, so a quiet hour is a pause and a round is a burst. The first starts
 * with the play and the last early enough to have landed when it ends.
 *
 * No two start under `MIN_GAP` apart. Gaps that would be shorter are held at
 * `MIN_GAP` and the longer ones give up the time, in proportion to their own
 * length. `undefined` when even `MIN_GAP` each doesn't fit (29 blocks and
 * more in the longest play), and the blocks then land evenly.
 *
 * @param times - when each block was drunk, in the blocks' order
 */
function getNightLands(
  times: Timestamp[],
  duration: number,
): number[] | undefined {
  const span = duration - GROW;
  const raw = times.slice(1).map((time, index) => time - times[index]);
  if (times.length < 2 || raw.length * MIN_GAP >= span) {
    return undefined;
  }

  const held = new Set<number>();
  let gaps: number[] = [];
  for (;;) {
    const rest = span - held.size * MIN_GAP;
    const restRaw = raw.reduce(
      (sum, gap, index) => (held.has(index) ? sum : sum + gap),
      0,
    );
    gaps = raw.map((gap, index) => {
      if (held.has(index)) {
        return MIN_GAP;
      }
      return restRaw > 0 ? (gap / restRaw) * rest : 0;
    });
    const short = gaps.findIndex(
      (gap, index) => !held.has(index) && gap < MIN_GAP,
    );
    if (short < 0) {
      break;
    }
    held.add(short);
  }

  const lands = [0];
  gaps.forEach(gap => lands.push((lands.at(-1) ?? 0) + gap));
  // The sum of the gaps is the span, give or take what floats lose. It's
  // less when every gap was held, as for blocks all drunk at one time, and
  // then the burst stays a burst.
  const last = lands.length - 1;
  if (Math.abs(lands[last] - span) < 1e-6) {
    lands[last] = span;
  }
  return lands;
}

/**
 * When a play gets to a moment of the night, in ms: read off the blocks'
 * own times and landings, between the two around it. Before the first block
 * it's the start of the play and after the last its last landing. A time that
 * several blocks share is where the first of them lands.
 */
function getPlayMoment(
  ts: Timestamp,
  times: Timestamp[],
  lands: number[],
): number {
  const next = times.findIndex(time => time >= ts);
  if (next < 0) {
    return lands.at(-1) ?? 0;
  }
  const nextTime = times[next];
  const nextLand = lands.at(next) ?? 0;
  if (next === 0 || nextTime === ts) {
    return nextLand;
  }
  const previousTime = times[next - 1];
  const previousLand = lands.at(next - 1) ?? 0;
  return (
    previousLand +
    ((ts - previousTime) / (nextTime - previousTime)) *
      (nextLand - previousLand)
  );
}

/**
 * The photos of a timed night (docs/session-replay.md, 9.1): the ones whose
 * time lies on the night, from its first drink to its end, both included, in
 * the order they're given in. A photo added before the first drink, after the
 * end, or with no time that can be read isn't one.
 */
function getNightPhotos<TPhoto extends NightPhotoTime>(
  night: Pick<SessionNight, 'first' | 'end'>,
  photos: readonly TPhoto[],
): TPhoto[] {
  return photos.filter(
    ({ts}) => Number.isFinite(ts) && ts >= night.first && ts <= night.end,
  );
}

/**
 * The play of a timed night: its blocks land in the night's rhythm
 * (`getNightLands`, or evenly where that doesn't fit), and the timeline has
 * the night along with it (`night`): its timezone, its first and last drink,
 * and when the play gets to the last drink and to each of its groups.
 * `undefined` when there's nothing to play, as for a plain night.
 *
 * A first drink before the first block's, or a last one after the last
 * block's, has no block: it counts 0 units, or it's the rest of a merged
 * block's level. Each is a moment of the rhythm all the same, so the play
 * starts at the first drink and gets to the last before its end, and the
 * clock and the marks go through the whole night instead of jumping.
 *
 * The photos on the night (`getNightPhotos`) get theirs from the moments the
 * night's clock runs between, its groups' and its last drink's
 * (`getSessionReplayClock`), so each comes in as the marker on the line gets
 * to it. Read off the blocks instead, one soon after a round would come in
 * late: the blocks of a round land one after another while the clock is
 * already on its way to the next group. One after the last drink gets the
 * last drink's. Every one steps in on the top of the page but the first
 * photo there.
 *
 * Numbers without the blocks' times play as a plain night.
 *
 * @param photos - the photos on the top of the page, in its order (oldest
 *   first). Left out, the play has none.
 */
function getNightReplayTimeline(
  numbers: SessionNumbers,
  night: SessionNight,
  photos: readonly NightPhotoTime[] = [],
): SessionReplayTimeline | undefined {
  const even = getSessionReplayTimeline(numbers);
  const times = numbers.blockTimes;
  if (!even || times?.length !== even.steps.length) {
    return even;
  }
  // The night's moments: its first drink, the blocks and its last drink.
  const hasHead = night.first < times[0];
  const hasTail = night.last > (times.at(-1) ?? night.last);
  const anchorTimes = [
    ...(hasHead ? [night.first] : []),
    ...times,
    ...(hasTail ? [night.last] : []),
  ];
  const lastLand = even.duration - GROW;
  const anchorLands =
    getNightLands(anchorTimes, even.duration) ??
    anchorTimes.map(
      (_, index) => (index / (anchorTimes.length - 1)) * lastLand,
    );
  const head = hasHead ? 1 : 0;
  const lands = anchorLands.slice(head, head + times.length);
  const timeline = getSessionReplayTimeline(numbers, lands) ?? even;
  const momentOf = (ts: Timestamp) =>
    getPlayMoment(ts, anchorTimes, anchorLands);
  const toAt = momentOf(night.last);
  const groups = night.groups.map(({ts}) => ({ts, at: momentOf(ts)}));
  const clockTimes = [...groups.map(({ts}) => ts), night.last];
  const clockLands = [...groups.map(({at}) => at), toAt];
  const firstPhotoId = photos.at(0)?.id;
  const nightPhotos = getNightPhotos(night, photos).map(
    ({id, ts}): SessionReplayPhoto => ({
      id,
      at: getPlayMoment(ts, clockTimes, clockLands),
      steps: id !== firstPhotoId,
    }),
  );
  return {
    ...timeline,
    night: {
      timezone: night.timezone,
      from: night.first,
      to: night.last,
      toAt,
      groups,
    },
    // Only when there are some, so a night without photos plays as before.
    ...(nightPhotos.length > 0 ? {photos: nightPhotos} : {}),
  };
}

export {
  getNightLands,
  getNightPhotos,
  getNightReplayTimeline,
  getPlayMoment,
  getSessionNight,
};
export type {
  GetSessionNightOptions,
  NightPhotoTime,
  SessionNight,
  SessionNightGroup,
  SessionNightLevel,
};
