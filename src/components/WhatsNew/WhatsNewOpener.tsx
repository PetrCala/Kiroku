import React, {useEffect, useState, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import useFeatureFlagResolver from '@hooks/useFeatureFlagResolver';
import useHasReadOnyx from '@hooks/useHasReadOnyx';
import useHasSyncedSinceCameToFront from '@hooks/useHasSyncedSinceCameToFront';
import useIsAppVisible from '@hooks/useIsAppVisible';
import useNudgeCover, {NUDGE_COVER_KEYS} from '@hooks/useNudgeCover';
import useOwnLiveSession from '@hooks/useOwnLiveSession';
import useRecapRival from '@hooks/useRecapRival';
import Log from '@libs/Log';
import {
  getMountedFrontScreen,
  subscribeToFrontRoute,
} from '@libs/Navigation/frontRoute';
import {NAVIGATE_SETTLE_MS} from '@libs/Navigation/guards/OnboardingGuard';
import {getNotesToOpen} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import * as Modal from '@userActions/Modal';
import * as PlusActions from '@userActions/Plus';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';
import type {HeldSessionDelete, Preferences} from '@src/types/onyx';
import pkg from '../../../package.json';

/** An account from before this feature, as far as this file is concerned. */
const NOTHING_SEEN = '';

const OPENER_KEYS = [
  ...NUDGE_COVER_KEYS,
  ONYXKEYS.ONGOING_SESSION_DATA,
  ONYXKEYS.CACHED_DRINKING_SESSIONS,
  ONYXKEYS.HELD_SESSION_DELETE,
];

/** `undefined` only while the preferences haven't been read. */
const seenVersionSelector = (preferences: OnyxEntry<Preferences>) =>
  preferences
    ? (preferences.whats_new_seen_version ?? NOTHING_SEEN)
    : undefined;

const isDeleteHeldSelector = (held: OnyxEntry<HeldSessionDelete>) => !!held;

type NotesProps = {
  notes: ReleaseNotes;
};

/**
 * Opens the notes once everything in docs/whats-new.md, 3, holds, and still does
 * after a settle window (`NAVIGATE_SETTLE_MS`), for the recap's reason: an answer
 * of the server doesn't arrive in one piece, and what this account has seen on
 * another device can be the last to come.
 *
 * It lives for one return, and only while the chance lasts. Until the screen is
 * up it goes on looking, and whatever stops holding calls the screen off.
 */
function ReturnOpener({notes}: NotesProps) {
  const screen = useSyncExternalStore(
    subscribeToFrontRoute,
    getMountedFrontScreen,
  );
  const {rival, isRead: areRivalsRead} = useRecapRival(true);
  const {isHomeAsking} = useNudgeCover();
  const liveSession = useOwnLiveSession();
  // The offer to undo it is at the bottom of Home.
  const [isDeleteHeld] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE, {
    selector: isDeleteHeldSelector,
    canBeMissing: true,
  });
  const isPlusPageUp = useSyncExternalStore(
    PlusActions.subscribeToFullScreen,
    PlusActions.getIsFullScreenUp,
  );
  // Not `isRead` of `useNudgeCover`. That goes by `status`, which hangs for who
  // mounts after one of the keys was emptied, and this mounts on every return.
  const areKeysRead = useHasReadOnyx(OPENER_KEYS);
  const hasSynced = useHasSyncedSinceCameToFront();
  const isVisible = useIsAppVisible();

  // Something had the screen. Then this isn't the first thing they see any more,
  // also if that's gone again at once.
  const [isTooLate, setIsTooLate] = useState(false);
  if (rival && !isTooLate) {
    setIsTooLate(true);
  }

  const isDue =
    !isTooLate &&
    !rival &&
    screen === SCREENS.HOME &&
    hasSynced &&
    isVisible &&
    areRivalsRead &&
    areKeysRead &&
    !liveSession &&
    !isDeleteHeld &&
    !isHomeAsking &&
    !isPlusPageUp;

  const [isSettled, setIsSettled] = useState(false);
  if (isSettled && !isDue) {
    setIsSettled(false);
  }
  useEffect(() => {
    if (!isDue) {
      WhatsNewOpening.callOff();
      return;
    }
    const timer = setTimeout(() => setIsSettled(true), NAVIGATE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [isDue]);
  useEffect(() => WhatsNewOpening.callOff, []);

  const canOpen = isDue && isSettled;
  useEffect(() => {
    // The record of modals can miss one that's still up (`useRecapRival`).
    if (!canOpen || !Modal.areAllModalsHidden()) {
      return;
    }
    Log.info("[WhatsNewOpener] Opening a release's screen", false, {
      version: notes.version,
    });
    WhatsNewOpening.open(notes);
  }, [canOpen, notes]);

  return null;
}

/** Hears of the chance to open, which the morning recap has too. */
function WaitingNotes({notes}: NotesProps) {
  const chanceNo = useSyncExternalStore(
    WhatsNewOpening.subscribeToChance,
    WhatsNewOpening.getChanceNo,
  );
  return chanceNo === undefined ? null : (
    <ReturnOpener key={chanceNo} notes={notes} />
  );
}

/**
 * Opens the screen of a big release by itself (docs/whats-new.md, 3), if there's
 * one this account hasn't seen. Nearly always there's none, and then nothing
 * here hears of a touch, a session or a screen. Renders nothing.
 */
function WhatsNewOpener() {
  const [seenVersion] = useOnyx(ONYXKEYS.PREFERENCES, {
    selector: seenVersionSelector,
    canBeMissing: true,
  });
  const isFlagOn = useFeatureFlagResolver();
  const notes =
    seenVersion === undefined
      ? undefined
      : getNotesToOpen({seenVersion, appVersion: pkg.version, isFlagOn});
  return notes ? <WaitingNotes notes={notes} /> : null;
}

WhatsNewOpener.displayName = 'WhatsNewOpener';

export default WhatsNewOpener;
