/**
 * Follows somebody from setting out to log a session to its first drink and to
 * its end, for the three `logging_*` events.
 *
 * Only sessions opened in this run of the app are followed, so nothing here is
 * stored, and a call about any other session (an old one saved again, one
 * started on the watch) comes to nothing. The calls sit in the middle of
 * `actions/DrinkingSession`, so none of them throws, waits or answers anything.
 */
import type {NavigationState, PartialState} from '@react-navigation/native';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import * as EventBuffer from './EventBuffer';
import {EVENTS, toSeconds} from './events';
import type {LoggingMode, LoggingOutcome} from './events';
import quietly from './quietly';

type Flow = {
  sessionId: DrinkingSessionId;
  mode: LoggingMode;
  openedAt: number;

  /** When it was opened, as `EventBuffer.getPeriod` counts */
  period: number;

  /** Whether the first drink is in. One removed and added again isn't a first. */
  hasDrink: boolean;

  /** Whether the navigation has shown a screen of the session yet. */
  isOnScreen: boolean;
};

/** One of each kind at most: there is one live session, and one edit buffer. */
const flows: Partial<Record<LoggingMode, Flow>> = {};

/**
 * The flow of a session, if one is being followed. Not one from before another
 * account signed in or the setting was switched off: how long it took would tell
 * about that time too.
 */
function getFlow(sessionId: DrinkingSessionId | undefined): Flow | undefined {
  const flow = [flows.live, flows.past].find(
    candidate => !!sessionId && candidate?.sessionId === sessionId,
  );
  return flow?.period === EventBuffer.getPeriod() ? flow : undefined;
}

function endFlow(flow: Flow, outcome: LoggingOutcome) {
  delete flows[flow.mode];
  EventBuffer.log('logging_finished', {
    mode: flow.mode,
    outcome,
    seconds: toSeconds(
      flow.openedAt,
      Date.now(),
      EVENTS.logging_finished.seconds,
    ),
  });
}

/** Somebody set out to log: they started a live session, or a past one. */
function opened(sessionId: DrinkingSessionId, mode: LoggingMode) {
  quietly(() => {
    // Not followed while counting is off, or switching it on halfway would
    // count the end of something that was never opened.
    if (EventBuffer.isOff()) {
      delete flows[mode];
      return;
    }
    // A new draft takes the place of the last one in the edit buffer. A live
    // session that is still here ended somewhere else, and how isn't known.
    const replaced = getFlow(flows.past?.sessionId);
    if (mode === 'past' && replaced) {
      endFlow(replaced, 'discarded');
    }
    flows[mode] = {
      sessionId,
      mode,
      openedAt: Date.now(),
      period: EventBuffer.getPeriod(),
      hasDrink: false,
      isOnScreen: false,
    };
    EventBuffer.log('logging_opened', {mode});
  });
}

function hasDrinks(session: DrinkingSession): boolean {
  return (
    Object.keys(session.entries ?? {}).length > 0 ||
    Object.values(session.drinks ?? {}).some(drinks =>
      Object.values(drinks ?? {}).some(count => !!count),
    )
  );
}

/** A drink went into a session, given as it was before that. */
function drinkAdded(session: DrinkingSession) {
  quietly(() => {
    const flow = getFlow(session.id);
    if (!flow || flow.hasDrink) {
      return;
    }
    flow.hasDrink = true;
    // The watch may have been first, and nobody was timing that.
    if (hasDrinks(session)) {
      return;
    }
    EventBuffer.log('logging_first_drink', {
      mode: flow.mode,
      seconds: toSeconds(
        flow.openedAt,
        Date.now(),
        EVENTS.logging_first_drink.seconds,
      ),
    });
  });
}

/**
 * A session's entries are about to change by `patch`. Besides new drinks that
 * is every edit and removal, which this leaves out.
 */
function entriesChanged(session: DrinkingSession, patch: SessionEntries) {
  quietly(() => {
    const hasNewDrink = Object.entries(patch).some(
      ([entryId, entry]) => !session.entries?.[entryId] && !entry.deleted,
    );
    if (hasNewDrink) {
      drinkAdded(session);
    }
  });
}

/** A session was saved for good, or thrown away. */
function finished(sessionId: DrinkingSessionId, outcome: LoggingOutcome) {
  quietly(() => {
    const flow = getFlow(sessionId);
    if (flow) {
      endFlow(flow, outcome);
    }
  });
}

function hasScreenOf(
  state: NavigationState | PartialState<NavigationState> | undefined,
  sessionId: DrinkingSessionId,
): boolean {
  return !!state?.routes.some(
    ({params, state: nestedState}) =>
      (params as {sessionId?: unknown} | undefined)?.sessionId === sessionId ||
      hasScreenOf(nestedState, sessionId),
  );
}

/**
 * Notice a past session that was never saved being left. There are many ways
 * out of it (the header, a swipe, the browser's Back, a tap beside the panel)
 * and none of them calls an action, but after each the navigation holds no
 * screen of that session any more. A live session goes on without a screen.
 */
function handleNavigation(state: NavigationState | undefined) {
  quietly(() => {
    const flow = getFlow(flows.past?.sessionId);
    if (!flow || !state) {
      return;
    }
    if (hasScreenOf(state, flow.sessionId)) {
      flow.isOnScreen = true;
    } else if (flow.isOnScreen) {
      endFlow(flow, 'discarded');
    }
  });
}

export {drinkAdded, entriesChanged, finished, handleNavigation, opened};
