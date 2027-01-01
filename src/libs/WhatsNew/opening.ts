import {
  getFrontRouteKey,
  getMountedFrontScreen,
  subscribeToFrontRoute,
} from '@libs/Navigation/frontRoute';
import * as RecapOpening from '@libs/RecapOpening';
import SCREENS from '@src/SCREENS';
import type {ReleaseNotes} from './types';

/**
 * Where the screen of a big release is. Only `up` is it there for anybody:
 * before that and after it, it slides, and every touch goes to what's below.
 */
type Stage = 'coming' | 'up' | 'leaving';

type ShownNotes = {
  notes: ReleaseNotes;

  stage: Stage;

  /** From the test tools. What the account has seen stays as it is */
  isTest: boolean;

  /** Which time it is that it opens, since the app started */
  openingNo: number;
};

/**
 * The screen of a big release as it lies over the app (docs/whats-new.md, 3):
 * which notes are on it, and how far it has come. Kept here and not in a
 * component, because most of what takes it away isn't React's: a touch, a key,
 * another screen, the app going to the background. It's for this run of the app
 * only. What the account has seen is in its preferences.
 *
 * While it comes up it goes by the chance it took (`RecapOpening`): whatever
 * would have ended that takes it away, and it hasn't been there.
 */
let shown: ShownNotes | undefined;

let openingNo = 0;

/** The route it lies over. With another one in front it has no place. */
let routeKey: string | undefined;

/** The last return on which they were somewhere else before this could open. */
let awayOnReturnNo: number | undefined;

const listeners = new Set<() => void>();
let stopFollowing: (() => void) | undefined;

function show(next: ShownNotes | undefined): void {
  if (next === shown) {
    return;
  }
  shown = next;
  listeners.forEach(listener => listener());
}

/** Something else wants the screen. That only matters until it's up. */
function callOff(): void {
  if (RecapOpening.getChance() !== 'opening') {
    return;
  }
  RecapOpening.endChance('screen');
}

/** It's gone, at once. If it wasn't up yet, its chance goes with it. */
function remove(): void {
  stopFollowing?.();
  stopFollowing = undefined;
  show(undefined);
  callOff();
}

/** Take it away if what it goes by has changed. */
function follow(): void {
  const isCalledOff =
    shown?.stage === 'coming' &&
    !shown.isTest &&
    RecapOpening.getChance() !== 'opening';
  if (isCalledOff || getFrontRouteKey() !== routeKey) {
    remove();
  }
}

function start(notes: ReleaseNotes, isTest: boolean): void {
  routeKey = getFrontRouteKey();
  openingNo += 1;
  show({notes, isTest, openingNo, stage: 'coming'});
  // Only while it's there, so that a session starts and a tab opens without a
  // word to anything here.
  const stopRoute = subscribeToFrontRoute(follow);
  const stopChance = RecapOpening.subscribe(follow);
  stopFollowing = () => {
    stopRoute();
    stopChance();
  };
}

/** It may open by itself (`WhatsNewOpener`). Nothing happens if it's too late. */
function open(notes: ReleaseNotes): void {
  if (shown || !RecapOpening.startWhatsNew()) {
    return;
  }
  start(notes, false);
}

/** The test tools open it, whatever the rules say. */
function openForTest(notes: ReleaseNotes): void {
  remove();
  start(notes, true);
}

/**
 * It has come all the way up.
 *
 * @returns Whether this is when the account has seen it: once, and never for a
 *   test
 */
function arrive(): boolean {
  if (shown?.stage !== 'coming') {
    return false;
  }
  const {isTest} = shown;
  show({...shown, stage: 'up'});
  if (!isTest) {
    // The recap doesn't come after it on the same return.
    RecapOpening.endChance('whatsNew');
  }
  return !isTest;
}

/** They're done with it. */
function close(): void {
  if (shown?.stage !== 'up') {
    return;
  }
  show({...shown, stage: 'leaving'});
}

/**
 * A finger went down on the screens below, or a screen reader pressed something
 * there. While it slides that's somebody doing something, and it doesn't slide
 * on over that.
 */
function noticeTouch(): void {
  if (!shown || shown.stage === 'up') {
    return;
  }
  remove();
}

/** Another screen than Home is in front. Not while that isn't known yet. */
function isElsewhere(): boolean {
  const screen = getMountedFrontScreen();
  return !!screen && screen !== SCREENS.HOME;
}

/**
 * The return on which the screen may open now, or is on its way up. `undefined`
 * if it may not: something came first, or they aren't on Home, or haven't been
 * all along. Back in a live session it's `undefined` from the start, and stays
 * that as they log.
 */
function getChanceNo(): number | undefined {
  const returnNo = RecapOpening.getReturnNo();
  return RecapOpening.isOpenToWhatsNew() &&
    awayOnReturnNo !== returnNo &&
    !isElsewhere()
    ? returnNo
    : undefined;
}

/** Follow `getChanceNo`. Only while there are notes that wait to open. */
function subscribeToChance(listener: () => void): () => void {
  const notice = () => {
    if (RecapOpening.isOpenToWhatsNew() && isElsewhere()) {
      awayOnReturnNo = RecapOpening.getReturnNo();
    }
    listener();
  };
  notice();
  const stopRoute = subscribeToFrontRoute(notice);
  const stopChance = RecapOpening.subscribe(notice);
  return () => {
    stopRoute();
    stopChance();
  };
}

function getShown(): ShownNotes | undefined {
  return shown;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  arrive,
  callOff,
  close,
  getChanceNo,
  getShown,
  noticeTouch,
  open,
  openForTest,
  remove,
  subscribe,
  subscribeToChance,
};
export type {ShownNotes};
