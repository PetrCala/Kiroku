import React, {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import MorningRecap from '@components/MorningRecap';
import type {MorningRecapProps} from '@components/MorningRecap';
import RecapLoading from '@components/MorningRecap/RecapLoading';
import useRecapOpening from '@components/MorningRecap/useRecapOpening';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useHasReadOnyx from '@hooks/useHasReadOnyx';
import useLocalize from '@hooks/useLocalize';
import useMorningRecapEnabled from '@hooks/useMorningRecapEnabled';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import {takesDrinksFromOthers} from '@libs/JoinedSessionDrinks';
import Log from '@libs/Log';
import {
  createDraft,
  getRecapCandidate,
  getRecapNight,
  getRecapNow,
  isInUseAgain,
  isRecapNightRunning,
  planRecap,
  withoutDrink,
} from '@libs/MorningRecap';
import type {
  RecapEnd,
  RecapNight,
  RecapNow,
  RecapPlan,
  RecapResult,
} from '@libs/MorningRecap';
import Navigation from '@libs/Navigation/Navigation';
import openOwnSession from '@libs/openOwnSession';
import {getSessionDisplayName} from '@libs/SessionName';
import {isSharedSession} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {
  addRecapDrink,
  discardRecapDraft,
  finishRecap,
  openRecapDraft,
  setRecapStep,
  takeBackRecapDrink,
} from '@userActions/MorningRecap';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  RecapDraft,
} from '@src/types/onyx';
import MorningRecapFrame from './MorningRecapFrame';
import useRecapDrinks from './useRecapDrinks';
import useRecapExit from './useRecapExit';

/** What says which night it is, besides the stored sessions. */
const NIGHT_KEYS = [
  ONYXKEYS.ONGOING_SESSION_DATA,
  ONYXKEYS.MORNING_RECAP_DRAFT,
  ONYXKEYS.MORNING_RECAP_DONE,
];

/** Back to whatever the recap opened over. */
const goBack = () => Navigation.goBack(ROUTES.HOME);

/**
 * Home, from anywhere: the live session's page may be right under the recap,
 * and its session has just ended.
 */
const goHome = () => Navigation.resetToHome();

/** What the device knows about the night. Kept as it was once the recap is over. */
type RecapSource = {
  stored: DrinkingSessionList | undefined;
  live: DrinkingSession | undefined;
  draft: RecapDraft | undefined;
};

/** The night and its plan, or nothing when there's no night to show. */
function readSource(
  {stored, live, draft}: RecapSource,
  sessionId: DrinkingSessionId,
): {night: RecapNight; plan: RecapPlan} | undefined {
  const night = getRecapNight({stored, live}, sessionId);
  const plan = night && planRecap(night, draft);
  return night && plan ? {night, plan} : undefined;
}

function logFailure(error: unknown) {
  Log.warn('[MorningRecap] The recap could not be finished', {
    error: error instanceof Error ? error.message : String(error),
  });
}

/**
 * The ways to finish a recap: "Save and end the session", the cross, and
 * "Finish later", which is there when the session couldn't be checked.
 */
type WayToFinish = 'save' | 'leave' | 'later';

type OpenRecapProps = {
  sessionId: DrinkingSessionId;

  /** The time the recap was opened. What's shown and what's saved go by it. */
  now: RecapNow;

  source: RecapSource;
  firstNight: RecapNight;
};

/** The recap of one night, from its opening to its end. */
function OpenRecap({sessionId, now, source, firstNight}: OpenRecapProps) {
  const {exit, close} = useRecapExit();
  const {drinkKeys, drinksToUnits, getDrink} = useRecapDrinks(firstNight);
  const {preferredLocale} = useLocalize();
  const dayStartHour = useOwnDayStartHour();
  // Which of the ways to finish is waiting for its answer.
  const [finishing, setFinishing] = useState<WayToFinish>();
  // Which of them was refused, until something changes or it's tried again.
  const [refused, setRefused] = useState<{
    way: WayToFinish;
    isUnconfirmed: boolean;
  }>();
  const [savedEnd, setSavedEnd] = useState<RecapEnd>();
  // What `finishRecap` found out. The rest of the time the sessions say it.
  const [foundEnded, setFoundEnded] = useState<MorningRecapProps['ended']>();

  useEffect(() => {
    openRecapDraft(sessionId);
  }, [sessionId]);

  const {stored, live, draft} = source;
  const storedSession = stored?.[sessionId];
  const isRunning = isRecapNightRunning({stored, live}, sessionId);
  // Shared or joined with others meanwhile, so the recap can't finish it any
  // more. It goes on running. What others log in it isn't the user's to go
  // through, so the night stays as it was here too.
  const isWithOthers =
    isSharedSession(storedSession) || takesDrinksFromOthers(storedSession);
  const hasPlan = !!readSource(source, sessionId);

  // From the tap that finishes the recap until it's gone from the screen, the
  // night stays as it was: the draft goes before the recap has faded out, and
  // so does the session's running copy. The same once it's over elsewhere.
  const isHeld = !!finishing || !!exit;
  const [shown, setShown] = useState(source);
  // The cross was tapped in another tab. The drinks are in the session, and the
  // recap counts as seen, so it closes here too.
  const isLeftElsewhere = !isHeld && isRunning && !!shown.draft && !draft;
  useEffect(() => {
    if (!isLeftElsewhere) {
      return;
    }
    close(goBack);
  }, [isLeftElsewhere, close]);
  // Something was logged in it since the recap opened: it was left on the
  // screen, and they went on drinking. They're out, so it gets out of the way
  // and keeps everything, like "Finish later". Only when what they added doesn't
  // fit in with the new drinks it stays, and says so.
  const night = getRecapNight({stored, live}, sessionId);
  const isInUse =
    !isHeld &&
    refused?.way !== 'later' &&
    !isLeftElsewhere &&
    isRunning &&
    !isWithOthers &&
    !!night &&
    isInUseAgain(night, now, draft);
  useEffect(() => {
    if (!isInUse) {
      return;
    }
    finishRecap(draft ?? createDraft(sessionId), {
      shouldEnd: false,
      shouldKeepDraft: true,
      now,
    })
      .then(({status}) => {
        if (status === 'refused') {
          setRefused({way: 'later', isUnconfirmed: false});
          return;
        }
        close(goBack);
      })
      .catch((error: unknown) => {
        logFailure(error);
        close(goBack);
      });
  }, [isInUse, draft, sessionId, now, close]);
  if (
    !isHeld &&
    !isLeftElsewhere &&
    !isInUse &&
    isRunning &&
    !isWithOthers &&
    hasPlan &&
    (shown.stored !== stored || shown.live !== live || shown.draft !== draft)
  ) {
    setShown(source);
  }
  const view = readSource(shown, sessionId);
  const shownDraft = shown.draft;
  // A recap that's picked up where it was left comes without the opening.
  const opening = useRecapOpening({
    plan: view?.plan,
    now,
    shouldPlay:
      !shownDraft || (shownDraft.step === 0 && shownDraft.added.length === 0),
  });
  const addedCount = shownDraft?.added.length ?? 0;

  const endedElsewhere =
    isHeld || (isRunning && !isWithOthers) ? undefined : {canOpen: !!night};
  // Every logged drink was removed on another device. The session still runs,
  // but there's no night left to go through.
  const isEmptied = !isHeld && isRunning && !hasPlan;
  const over =
    foundEnded ??
    endedElsewhere ??
    (isEmptied ? {canOpen: false, isEmptied} : undefined);
  // Two tabs share the drinks, and the other one may have saved them. Or they
  // got in from here before the session ended: with "Finish later", or right
  // during the save. The live copy has those first.
  const entriesNow = night?.entries;
  const savedCount =
    shownDraft?.added.filter(({id}) => {
      const entry = entriesNow?.[id];
      return !!entry && !entry.deleted;
    }).length ?? 0;
  const ended = over && {
    ...over,
    ...(isSharedSession(storedSession) && {isShared: true}),
    // Once it has ended, that is what there is to say.
    ...(isRunning && takesDrinksFromOthers(storedSession) && {isJoined: true}),
    ...(savedCount > 0 && {
      saved: savedCount === addedCount ? ('all' as const) : ('some' as const),
    }),
  };

  const onAnswer = (result: RecapResult, way: WayToFinish) => {
    switch (result.status) {
      case 'ended':
        setSavedEnd(result.end);
        close(goHome);
        break;
      case 'left':
        close(goBack);
        break;
      case 'not-running':
        setFinishing(undefined);
        setFoundEnded({canOpen: result.canOpen});
        break;
      case 'refused':
      default:
        setFinishing(undefined);
        setRefused({way, isUnconfirmed: result.reason === 'unconfirmed'});
    }
  };

  const finish = (way: WayToFinish) => {
    // "Finish later" is on the refusal, which stays there while the recap goes.
    if (way !== 'later') {
      setRefused(undefined);
    }
    setFinishing(way);
    finishRecap(shownDraft ?? createDraft(sessionId), {
      shouldEnd: way === 'save',
      ...(way === 'later' && {shouldKeepDraft: true}),
      now,
    })
      .catch((error: unknown): RecapResult => {
        logFailure(error);
        return {status: 'refused', reason: 'unavailable'};
      })
      .then(result => onAnswer(result, way));
  };

  const leaveEnded = (then: () => void) => {
    // Still what it says while it fades.
    setFoundEnded(ended);
    discardRecapDraft();
    close(then);
  };

  const leave = () => {
    if (isHeld) {
      return;
    }
    if (ended) {
      leaveEnded(goBack);
      return;
    }
    // It was said that what they added is kept. It isn't over with this.
    if (refused?.isUnconfirmed) {
      finish('later');
      return;
    }
    // It was said that the drinks can't get into the session as they are. They
    // stay in the draft, and the recap can be opened again.
    if (refused) {
      close(goBack);
      return;
    }
    if (addedCount > 0) {
      finish('leave');
      return;
    }
    // Nothing to lose, so nothing to wait for. It still counts as seen.
    finishRecap(shownDraft ?? createDraft(sessionId), {
      shouldEnd: false,
      now,
    }).catch(logFailure);
    close(goBack);
  };

  // The way out that always works. What an earlier try got into the session is
  // taken out again, and the recap counts as seen.
  const leaveEmpty = () => {
    if (isHeld) {
      return;
    }
    const ids = shownDraft?.added.map(({id}) => id) ?? [];
    ids.forEach(id => takeBackRecapDrink(id));
    finishRecap(
      ids.reduce(withoutDrink, shownDraft ?? createDraft(sessionId)),
      {shouldEnd: false, now},
    )
      .then(({status}) => {
        if (status === 'left') {
          return;
        }
        discardRecapDraft();
      })
      .catch((error: unknown) => {
        logFailure(error);
        discardRecapDraft();
      });
    close(goBack);
  };

  return (
    <MorningRecapFrame
      exit={exit}
      onEscape={leave}
      dawn={opening.dawn}
      label={getSessionDisplayName(firstNight, dayStartHour, preferredLocale)}
      testID={MorningRecapScreen.displayName}>
      {size =>
        !!view && (
          <MorningRecap
            night={view.night}
            plan={view.plan}
            draft={shownDraft}
            now={now}
            size={size}
            drinkKeys={drinkKeys}
            drinksToUnits={drinksToUnits}
            isSaving={finishing === 'save'}
            isLocked={isHeld}
            savedEnd={savedEnd}
            refusal={
              refused
                ? {
                    onTryAgain: () => finish(refused.way),
                    onLeaveEmpty: leaveEmpty,
                    onFinishLater: refused.isUnconfirmed
                      ? () => finish('later')
                      : undefined,
                    onDismiss: () => setRefused(undefined),
                  }
                : undefined
            }
            opening={opening}
            ended={ended}
            onAdd={(question, drinkKey) => {
              setRefused(undefined);
              return addRecapDrink(question, getDrink(drinkKey));
            }}
            onTakeBack={id => {
              setRefused(undefined);
              takeBackRecapDrink(id);
            }}
            onStepChange={setRecapStep}
            onSave={() => finish('save')}
            onClose={leave}
            onOpenSession={() =>
              leaveEnded(() => {
                goHome();
                if (!storedSession) {
                  return;
                }
                openOwnSession(sessionId, storedSession, live?.id);
              })
            }
          />
        )
      }
    </MorningRecapFrame>
  );
}

/** Finds the night to go through, once the device knows what it has. */
function RecapOfLastNight() {
  const [now] = useState(getRecapNow);
  const stored = useCurrentUserDrinkingSessions();
  const preferences = useCurrentUserPreferences();
  const [live] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const [anyDraft] = useOnyx(ONYXKEYS.MORNING_RECAP_DRAFT);
  const [done] = useOnyx(ONYXKEYS.MORNING_RECAP_DONE);
  const areKeysRead = useHasReadOnyx(NIGHT_KEYS);
  const {translate} = useLocalize();
  const {exit, close} = useRecapExit();

  const isReady = !!stored && !!preferences && areKeysRead;

  // Asked once. What changes later is the recap's to deal with.
  const [found, setFound] = useState<{night: RecapNight | undefined}>();
  if (isReady && !found) {
    setFound({night: getRecapCandidate({stored, live}, now, done, anyDraft)});
  }
  const night = found?.night;
  const hasNothing = !!found && !night;
  useEffect(() => {
    if (!hasNothing) {
      return;
    }
    goHome();
  }, [hasNothing]);

  if (!night) {
    return (
      <MorningRecapFrame
        exit={exit}
        onEscape={() => close(goBack)}
        label={translate('morningRecap.lastNight')}
        testID={MorningRecapScreen.displayName}>
        {() => <RecapLoading onClose={() => close(goBack)} />}
      </MorningRecapFrame>
    );
  }
  return (
    <OpenRecap
      sessionId={night.id}
      now={now}
      firstNight={night}
      source={{
        stored,
        live,
        draft: anyDraft?.sessionId === night.id ? anyDraft : undefined,
      }}
    />
  );
}

/**
 * The morning recap (docs/morning-recap.md): the day after a night whose
 * session was left running, over whatever the user was looking at.
 */
function MorningRecapScreen() {
  const isEnabled = useMorningRecapEnabled();
  return isEnabled ? <RecapOfLastNight /> : <NotFoundScreen />;
}

MorningRecapScreen.displayName = 'MorningRecapScreen';

export default MorningRecapScreen;
