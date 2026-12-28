import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';
// eslint-disable-next-line no-restricted-imports -- the type of the ref only
import type {ScrollView as RNScrollView} from 'react-native';
import Animated, {FadeIn, FadeOut} from 'react-native-reanimated';
import PressableWithoutFeedback from '@components/Pressable/PressableWithoutFeedback';
import ScrollView from '@components/ScrollView';
import useAndroidBackButtonHandler from '@hooks/useAndroidBackButtonHandler';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import {getSessionDay} from '@libs/DrinkingSessionUtils';
import getPlatform from '@libs/getPlatform';
import {
  checkRecapDrink,
  createDraft,
  getDraftStep,
  placeAdded,
  recapEnd,
} from '@libs/MorningRecap';
import type {
  RecapDrinkCheck,
  RecapEnd,
  RecapNight,
  RecapNow,
  RecapPlan,
} from '@libs/MorningRecap';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import {sumEntryUnits} from '@libs/SessionEntries';
import {getSessionDisplayName} from '@libs/SessionName';
import {formatDay, formatTime, getDay, getTimeOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import type {
  DrinkKey,
  DrinksToUnits,
  RecapDraft,
  RecapDrink,
  RecapQuestion as Question,
} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import EveningLine from './EveningLine';
import {getLineLayout, getLineWidth} from './lineLayout';
import {getLineOpening, getOpeningTimeline} from './openingTimeline';
import RecapAnnouncer from './RecapAnnouncer';
import RecapCue from './RecapCue';
import {getRecapDensity} from './recapDensity';
import RecapFooter from './RecapFooter';
import type {RecapFooterButton} from './RecapFooter';
import RecapHeader from './RecapHeader';
import RecapOpeningPart from './RecapOpeningPart';
import getLineModel, {getDrinksUnder, getGroupKeys} from './recapLineModel';
import getMisfits from './recapMisfits';
import RecapNotice from './RecapNotice';
import RecapQuestion from './RecapQuestion';
import RecapSummary from './RecapSummary';
import {
  countByType,
  getAddedLines,
  getCueTexts,
  getEndParams,
  getLineLabel,
  getQuestionTitle,
} from './recapTexts';
import {getWalkNight} from './recapWalk';
import type {RecapSize} from './types';
import type {RecapOpening} from './useRecapOpening';
import useRecapWalk from './useRecapWalk';

const SCREEN_FADE_IN = FadeIn.delay(120).duration(300);
const SCREEN_FADE_OUT = FadeOut.duration(240);

/** A night that started between these hours was "yesterday", not "last night". */
const DAYTIME_FROM_HOUR = 6;
const DAYTIME_TO_HOUR = 17;

/** The opening says "This afternoon" and "This evening" from these hours on. */
const AFTERNOON_FROM_HOUR = 12;
const EVENING_FROM_HOUR = 18;

type MorningRecapProps = {
  /** The session, with the drinks of both copies (`getRecapNight`) */
  night: RecapNight;

  /** What to show and ask about it (`planRecap`) */
  plan: RecapPlan;

  /** What the user has added so far. Until there is one, nothing can be added. */
  draft: RecapDraft | undefined;

  /** The time the recap was opened. All rough times go by it. */
  now: RecapNow;

  /** The room there is, without the safe areas */
  size: RecapSize;

  /** The drink types in the order of the chips, as it was when the recap opened */
  drinkKeys: DrinkKey[];

  drinksToUnits: DrinksToUnits | undefined;

  /** Says over the title that nothing is saved */
  isTest?: boolean;

  /** The answer to a save is on its way, and the button says so */
  isSaving?: boolean;

  /**
   * An answer is on its way, or the recap is closing. The screen stays as it is
   * and takes no more taps.
   */
  isLocked?: boolean;

  /**
   * The end the session was saved with. A drink that came in from another
   * device during the save moves it, and then it isn't the one worked out here.
   */
  savedEnd?: RecapEnd;

  /**
   * Set when the last save, or the last press of the cross, was refused. The
   * recap says why in place of the night, and every button there leads on.
   */
  refusal?: {
    onTryAgain: () => void;

    /** Leaves the session as it was, without any of the added drinks */
    onLeaveEmpty: () => void;

    /**
     * Set when the server didn't answer, so that nobody knows whether the
     * session has ended on another device. Leaves with everything kept, for a
     * recap that comes back.
     */
    onFinishLater?: () => void;

    /** Back to where the user was */
    onDismiss: () => void;
  };

  /**
   * The way the recap opens (`useRecapOpening`). Until it has landed, the first
   * screen is drawn from its time. Without it the recap is there at once.
   */
  opening?: RecapOpening;

  /**
   * Set once the recap can't finish the session any more: it isn't running, or
   * others have a part in it now.
   */
  ended?: {
    canOpen: boolean;

    /** It's its host's to end */
    isShared?: boolean;

    /** Still running, and joined with others', whose rounds can reach it */
    isJoined?: boolean;

    /** Every logged drink is gone, removed on another device */
    isEmptied?: boolean;

    /** How much of what was added here another tab has saved, if anything */
    saved?: 'all' | 'some';
  };

  onAdd: (
    question: Question,
    drinkKey: DrinkKey,
  ) => RecapDrinkCheck | 'unavailable';
  onTakeBack: (id: SessionEntryId) => void;
  onStepChange: (step: number) => void;
  onSave: () => void;
  onClose: () => void;
  onOpenSession: () => void;
};

const NO_DRINKS: RecapDrink[] = [];

/**
 * The morning recap (docs/morning-recap.md, 9): the night once more, what's
 * missing in it, and its end. The same for the real one and for the preview. It
 * draws what it's given and says what was tapped. Where the draft lives and
 * what saving does is the screen's to know.
 */
function MorningRecap({
  night,
  plan,
  draft: storedDraft,
  now,
  size,
  drinkKeys,
  drinksToUnits,
  isTest = false,
  isSaving = false,
  isLocked = false,
  savedEnd,
  refusal,
  opening,
  ended,
  onAdd,
  onTakeBack,
  onStepChange,
  onSave,
  onClose,
  onOpenSession,
}: MorningRecapProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const dayStartHour = useOwnDayStartHour();
  const draft = storedDraft ?? createDraft(plan.sessionId);
  const added = storedDraft?.added ?? NO_DRINKS;
  const {questions, timezone} = plan;

  const {walk, goNext, jumpToSummary, skipReplay, goBack, isTooSoon, settle} =
    useRecapWalk(getWalkNight(plan), getDraftStep(plan, draft), onStepChange);
  const isPlaying = !!walk.playing;

  // In a low window whatever comes next starts at the top, the replay too.
  const scrollRef = useRef<RNScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({y: 0, animated: false});
  }, [walk.step, isPlaying]);
  const isSummary = walk.step > questions.length;
  const isRefused = !!refusal && !ended;
  // Over a replay too. It may go on under what's said, but takes no taps.
  const hasNotice = !!ended || isRefused;
  const askedQuestion =
    isPlaying || walk.step === 0 || hasNotice
      ? undefined
      : questions.at(walk.step - 1);

  // One that has got into the session already ("Finish later", or a save cut
  // short) has its time there, and the session ends by that.
  const placed = placeAdded(plan, added, now)
    .map(drink => {
      const entry = night.entries?.[drink.id];
      return entry && !entry.deleted ? {...drink, ts: entry.ts} : drink;
    })
    .sort((a, b) => a.ts - b.ts);
  const end = savedEnd ?? recapEnd(plan, placed);
  const endParams = getEndParams(plan, end);
  const lineModel = getLineModel(plan, placed, end, walk, now);
  const steppedOn = questions.at(walk.step - 1);
  const addedHere =
    walk.step > 0 && steppedOn
      ? getDrinksUnder(questions, placed, steppedOn)
      : [];
  const density = getRecapDensity(size);
  const {isNarrow, isShort} = density;

  // The opening, until it has landed: the clock runs back from now to the
  // first drink, and every piece of the first screen is drawn from its time.
  const isOpening = !!opening?.isOpening;
  const timeline =
    opening && isOpening
      ? getOpeningTimeline({
          model: lineModel,
          layout: getLineLayout(
            lineModel,
            getLineWidth(size.width),
            size.width,
          ),
          now: now.time,
          deviceTimezone: now.deviceTimezone,
          timezone,
          isReducedMotion: opening.isReducedMotion,
        })
      : undefined;
  const drive =
    opening && timeline ? {time: opening.time, timeline} : undefined;
  // The first screen's buttons count from the landing, not from the start. The
  // ones of a refusal are where "Save" was tapped a moment ago.
  const settleRef = useRef(settle);
  useEffect(() => {
    settleRef.current = settle;
  }, [settle]);
  useEffect(() => {
    if (isOpening) {
      return;
    }
    settleRef.current();
  }, [isOpening, isRefused]);

  // A drink that couldn't be added, until the user adds one or goes on.
  const [failedAt, setFailedAt] = useState<number>();
  if (failedAt !== undefined && failedAt !== walk.step) {
    setFailedAt(undefined);
  }

  // The question's heading takes the focus again when this changes.
  const [focusKey, setFocusKey] = useState(0);

  // Where the finger last was on a chip, from the line's corner. The drink it
  // adds is the next one in the draft, and drops from there.
  const lineRef = useRef<View>(null);
  const touchRef = useRef<{x: number; y: number}>(undefined);
  const [drop, setDrop] = useState<{index: number; x: number; y: number}>();
  const dropped = drop ? added.at(drop.index) : undefined;
  const onChipTouch = (chip: View) => {
    touchRef.current = undefined;
    lineRef.current?.measureInWindow((lineX, lineY) => {
      chip.measureInWindow((x, y, width, height) => {
        touchRef.current = {
          x: x + width / 2 - lineX,
          y: y + height / 2 - lineY,
        };
      });
    });
  };

  // What the last tap did, for a screen reader. Worked out from the draft, as
  // the rough times are only known once the drink is in it.
  const [spoken, setSpoken] = useState({added, message: ''});
  if (spoken.added !== added) {
    const {added: before} = spoken;
    const isAdding = added.length > before.length;
    const [longer, shorter] = isAdding ? [added, before] : [before, added];
    const [changed, ...others] = longer.filter(
      ({id}) => !shorter.some(drink => drink.id === id),
    );
    let message = '';
    if (askedQuestion && changed && others.length === 0) {
      const ts = placed.find(({id}) => id === changed.id)?.ts;
      message = translate(
        isAdding
          ? 'morningRecap.question.added'
          : 'morningRecap.question.takenBack',
        {
          drinkKey: changed.key,
          time: ts === undefined ? undefined : formatTime(ts, timezone),
          count: addedHere.length,
          end: askedQuestion.type === 'after' ? endParams : undefined,
        },
      );
    }
    setSpoken({added, message});
  }

  useAndroidBackButtonHandler(() => {
    if (isLocked) {
      return true;
    }
    if (isRefused) {
      refusal.onDismiss();
    } else if (ended || !goBack()) {
      onClose();
    }
    return true;
  });

  const add = (drinkKey: DrinkKey) => {
    if (!askedQuestion || isLocked) {
      return;
    }
    const answer = onAdd(askedQuestion, drinkKey);
    setFailedAt(answer === 'unavailable' ? walk.step : undefined);
    if (answer !== 'ok') {
      return;
    }
    const touch = touchRef.current;
    touchRef.current = undefined;
    setDrop(touch && {index: added.length, ...touch});
  };

  const takeBack = (drinkKey: DrinkKey) => {
    if (!askedQuestion || isLocked) {
      return;
    }
    const last = addedHere.filter(({key}) => key === drinkKey).at(-1);
    if (!last) {
      return;
    }
    setFailedAt(undefined);
    onTakeBack(last.id);
    // The button goes with its last drink. On the web the focus would go too.
    const isLastOfType =
      addedHere.filter(({key}) => key === drinkKey).length === 1;
    if (isLastOfType && getPlatform() === CONST.PLATFORM.WEB) {
      setFocusKey(focusKey + 1);
    }
  };

  const day = formatDay(
    getSessionDay(night, dayStartHour),
    translate('morningRecap.dayFormat'),
    DateUtils.getDateFnsLocale(preferredLocale),
  );
  const startHour = getTimeOfDay(night.start_time, timezone).hours;
  const isDaytime =
    startHour >= DAYTIME_FROM_HOUR && startHour < DAYTIME_TO_HOUR;

  const getKicker = () => {
    if (isTest) {
      return translate('morningRecap.lastNightTest');
    }
    return translate(
      isDaytime ? 'morningRecap.yesterday' : 'morningRecap.lastNight',
    );
  };

  // Under the title. From the last question on it has the night's end, which
  // follows the last drink.
  const getHeaderTexts = (): {line: string; end?: string} => {
    const startTime = formatTime(plan.groups[0].from, timezone);
    if (ended) {
      return {line: day};
    }
    if (lineModel.end === undefined) {
      return {
        line: translate('morningRecap.stillRunning', {day, time: startTime}),
      };
    }
    if (!end.isAbout && endParams.time === startTime) {
      return {
        line: `${day} ·`,
        end: translate('morningRecap.startsAndEnds', {time: startTime}),
      };
    }
    return {
      line: translate('morningRecap.startedAt', {day, time: startTime}),
      end: translate('morningRecap.endedAt', endParams),
    };
  };

  const getEndedTitle = () => {
    if (ended?.isEmptied) {
      return translate('morningRecap.ended.emptied');
    }
    if (!ended?.canOpen) {
      return translate('morningRecap.ended.deleted');
    }
    if (ended.isJoined) {
      return translate('morningRecap.ended.joined');
    }
    return translate(
      ended.isShared ? 'morningRecap.ended.shared' : 'morningRecap.ended.title',
    );
  };

  const getEndedText = () =>
    [
      added.length > 0 &&
        ended?.saved !== 'all' &&
        translate(
          ended?.saved
            ? 'morningRecap.ended.someNotSaved'
            : 'morningRecap.ended.notSaved',
        ),
      ended?.canOpen &&
        translate(
          ended.isJoined
            ? 'morningRecap.ended.stillRunning'
            : 'morningRecap.ended.canEdit',
        ),
    ]
      .filter(Boolean)
      .join(' ');

  // Which drinks a refusal is about. Without any there's nothing to change, only
  // to try again.
  const misfits = getMisfits(night, draft, drinksToUnits);
  const hasMisfits = misfits.drinks.length > 0;
  // The drinks are fine, but nobody knows whether the session still runs.
  const isUnconfirmed = !hasMisfits && !!refusal?.onFinishLater;
  const getRefusalTitle = () => {
    if (hasMisfits) {
      return translate('morningRecap.refused.misfits', {
        drinks: countByType(misfits.drinks.map(({key}) => key)),
      });
    }
    return translate(
      isUnconfirmed
        ? 'morningRecap.refused.unconfirmed'
        : 'morningRecap.refused.unavailable',
    );
  };
  const getRefusalText = () => {
    if (hasMisfits) {
      return [
        misfits.hasTooMany &&
          translate('morningRecap.question.full', {
            maxUnits: CONST.MAX_ALLOWED_UNITS,
          }),
        misfits.hasNoUnits && translate('morningRecap.refused.noUnits'),
      ]
        .filter(Boolean)
        .join(' ');
    }
    if (isUnconfirmed) {
      return [
        translate('morningRecap.refused.mayHaveEnded'),
        added.length > 0 && translate('morningRecap.refused.isKept'),
      ]
        .filter(Boolean)
        .join(' ');
    }
    return translate('morningRecap.refused.tryLater');
  };

  // One screen of the walk. A new key fades it in over the one that leaves.
  const getScreen = (): {key: string; content: React.ReactNode} => {
    if (ended) {
      return {
        key: 'ended',
        content: (
          <RecapNotice
            title={getEndedTitle()}
            text={getEndedText()}
            testID="recap-ended"
          />
        ),
      };
    }
    if (isRefused) {
      return {
        key: 'refused',
        content: (
          <RecapNotice
            title={getRefusalTitle()}
            text={getRefusalText()}
            testID="recap-refused"
          />
        ),
      };
    }
    if (isSummary) {
      const loggedKeys = plan.groups.flatMap(getGroupKeys);
      const unitCount = roundToTwoDecimalPlaces(
        sumEntryUnits(
          [...loggedKeys, ...added.map(({key}) => key)].map(key => ({
            key,
            count: 1,
          })),
          drinksToUnits,
        ),
      );
      return {
        key: 'summary',
        content: (
          <RecapSummary
            total={translate('morningRecap.summary.total', {
              drinkCount: plan.drinkCount + added.length,
              unitCount,
            })}
            logged={{
              label: translate(
                isDaytime
                  ? 'morningRecap.summary.loggedYesterday'
                  : 'morningRecap.summary.loggedLastNight',
              ),
              value: translate('morningRecap.summary.logged', {
                drinks: countByType(loggedKeys),
              }),
            }}
            added={getAddedLines(plan, placed, translate)}
            end={translate('morningRecap.summary.endsAt', endParams)}
            saving={translate('morningRecap.summary.saving', endParams)}
            density={density}
          />
        ),
      };
    }
    if (askedQuestion) {
      const countsHere = countByType(addedHere.map(({key}) => key));
      // In the order of the chips. A type without one comes last.
      const order = [
        ...drinkKeys.filter(key => key !== CONST.DRINKS.KEYS.OTHER),
        CONST.DRINKS.KEYS.OTHER,
      ];
      const getPlace = (key: DrinkKey) =>
        order.includes(key) ? order.indexOf(key) : order.length;
      const fullKeys = drinkKeys.filter(
        key => checkRecapDrink(night, draft, key, drinksToUnits) === 'full',
      );
      const refusedNotice =
        failedAt === undefined ? undefined : ('unavailable' as const);
      return {
        key: `question-${walk.step}`,
        content: (
          <RecapQuestion
            title={getQuestionTitle(plan, askedQuestion, translate)}
            focusKey={focusKey}
            drinkKeys={drinkKeys}
            added={countsHere.sort((a, b) => getPlace(a.key) - getPlace(b.key))}
            fullKeys={fullKeys}
            notice={fullKeys.length > 0 ? 'full' : refusedNotice}
            density={density}
            onAdd={add}
            onTakeBack={takeBack}
            onChipTouch={onChipTouch}
          />
        ),
      };
    }
    const group = plan.groups[walk.group];
    const {label, line} = getCueTexts(plan, walk, added.length, translate);
    // What the line under the clock says while the drinks are counted.
    const countTexts = timeline?.counts.map(count =>
      count === plan.drinkCount
        ? line
        : translate('morningRecap.cue.logged', {
            drinkCount: count,
            addedCount: 0,
          }),
    );
    return {
      key: 'cue',
      content: (
        <RecapCue
          drinkKeys={[...new Set(getGroupKeys(group))]}
          time={formatTime(group.from, timezone)}
          label={label}
          line={line}
          isPlaying={isPlaying}
          shouldTakeFocus={!isOpening}
          density={density}
          opening={drive && countTexts ? {drive, countTexts} : undefined}
        />
      ),
    };
  };

  const getButtons = (): RecapFooterButton[] => {
    if (ended) {
      return [
        ...(ended.canOpen
          ? [
              {
                text: translate('morningRecap.ended.open'),
                onPress: onOpenSession,
                isSuggested: true,
                testID: 'recap-open-session',
              },
            ]
          : []),
        {
          text: translate('common.close'),
          onPress: onClose,
          isFlat: ended.canOpen,
          testID: 'recap-ended-close',
        },
      ];
    }
    if (isRefused) {
      const {onTryAgain, onLeaveEmpty, onFinishLater} = refusal;
      return [
        {
          text: hasMisfits
            ? translate('morningRecap.refused.takeBack', {
                count: misfits.drinks.length,
              })
            : translate('morningRecap.refused.tryAgain'),
          onPress: event => {
            if (isLocked || isTooSoon(event)) {
              return;
            }
            if (hasMisfits) {
              misfits.drinks.forEach(({id}) => onTakeBack(id));
              return;
            }
            onTryAgain();
          },
          isSuggested: true,
          testID: 'recap-refused-fix',
        },
        isUnconfirmed
          ? {
              text: translate('morningRecap.refused.finishLater'),
              onPress: event => {
                if (isLocked || isTooSoon(event)) {
                  return;
                }
                onFinishLater?.();
              },
              isFlat: true,
              testID: 'recap-finish-later',
            }
          : {
              text:
                added.length > 0
                  ? translate('morningRecap.refused.leave')
                  : translate('common.close'),
              onPress: event => {
                if (isLocked || isTooSoon(event)) {
                  return;
                }
                onLeaveEmpty();
              },
              isFlat: true,
              testID: 'recap-refused-leave',
            },
      ];
    }
    if (isSummary) {
      return [
        {
          text: translate('morningRecap.summary.save'),
          onPress: event => {
            // The summary has to be read before anything ends.
            if (isLocked || isTooSoon(event)) {
              return;
            }
            onSave();
          },
          isSuggested: true,
          isBusy: isSaving,
          testID: 'recap-save',
        },
      ];
    }
    if (walk.step > 0) {
      const hasAddedHere = addedHere.length > 0;
      return [
        {
          text: translate(
            hasAddedHere
              ? 'common.next'
              : 'morningRecap.question.nothingRemembered',
          ),
          onPress: event => {
            if (isLocked) {
              return;
            }
            goNext(event);
          },
          isSuggested: hasAddedHere,
          testID: 'recap-next',
        },
      ];
    }
    return [
      {
        text: translate(
          plan.groups.length === 1
            ? 'morningRecap.goOn'
            : 'morningRecap.goThrough',
        ),
        onPress: event => {
          // The chips need a draft to add to. It's there a moment after the
          // recap opens.
          if (!storedDraft || isLocked) {
            return;
          }
          goNext(event);
        },
        isSuggested: true,
        testID: 'recap-go-through',
      },
      {
        text: translate(
          added.length > 0
            ? 'morningRecap.nothingMore'
            : 'morningRecap.nothingMissing',
        ),
        onPress: event => {
          if (isLocked) {
            return;
          }
          jumpToSummary(event);
        },
        isFlat: true,
        testID: 'recap-nothing-missing',
      },
    ];
  };

  const screen = getScreen();
  // The first one is there with the recap itself. Only later ones fade in.
  const [firstKey] = useState(screen.key);
  const [hasMoved, setHasMoved] = useState(false);
  if (!hasMoved && screen.key !== firstKey) {
    setHasMoved(true);
  }
  const header = getHeaderTexts();
  const getBackAction = () => {
    if (isRefused) {
      return refusal.onDismiss;
    }
    return walk.step > 0 && !isPlaying && !ended ? goBack : undefined;
  };
  const onBack = getBackAction();

  // Over the morning sky, before the night's name: the part of the day it is
  // where the user is.
  const getMorningTexts = () => {
    const {hours} = getTimeOfDay(now.time, now.deviceTimezone);
    let partOfDay: 'morning' | 'afternoon' | 'evening' = 'morning';
    if (hours >= EVENING_FROM_HOUR) {
      partOfDay = 'evening';
    } else if (hours >= AFTERNOON_FROM_HOUR) {
      partOfDay = 'afternoon';
    }
    return {
      title: translate(`morningRecap.opening.${partOfDay}`),
      date: formatDay(
        getDay(now.time, now.deviceTimezone),
        translate('morningRecap.dayFormat'),
        DateUtils.getDateFnsLocale(preferredLocale),
      ),
    };
  };

  return (
    // It only scrolls in a window too low for the recap: a phone on its side, or
    // a browser zoomed in. Always there, so that turning the phone doesn't start
    // the recap over.
    <ScrollView
      ref={scrollRef}
      bounces={false}
      overScrollMode="never"
      style={styles.flex1}
      contentContainerStyle={styles.recapRoom}
      testID="recap-room">
      <View
        // Nothing is read out until the opening has landed, and a tap anywhere
        // lands it. The cross takes its own taps and closes.
        aria-hidden={isOpening}
        accessibilityElementsHidden={isOpening}
        importantForAccessibility={isOpening ? 'no-hide-descendants' : 'auto'}
        onStartShouldSetResponder={() => isOpening}
        onResponderRelease={opening?.skip}
        style={styles.flex1}
        testID="morning-recap">
        <View style={[styles.recapBody, isNarrow && styles.recapBodyNarrow]}>
          <RecapHeader
            kicker={getKicker()}
            title={getSessionDisplayName(night, dayStartHour, preferredLocale)}
            line={header.line}
            end={header.end}
            onBack={
              onBack
                ? () => {
                    if (isLocked) {
                      return;
                    }
                    onBack();
                  }
                : undefined
            }
            onClose={() => {
              opening?.skip();
              onClose();
            }}
            opening={drive ? {drive, ...getMorningTexts()} : undefined}
          />
          <View style={styles.flex1}>
            <View
              style={[
                styles.recapLineSpace,
                isShort && styles.recapLineSpaceShort,
              ]}>
              <EveningLine
                ref={lineRef}
                model={lineModel}
                containerWidth={size.width}
                accessibilityLabel={getLineLabel(
                  plan,
                  lineModel,
                  end,
                  translate,
                )}
                dropFrom={
                  drop && dropped
                    ? {id: dropped.id, x: drop.x, y: drop.y}
                    : undefined
                }
                opening={
                  opening && timeline
                    ? {time: opening.time, ...getLineOpening(timeline)}
                    : undefined
                }
                testID="recap-evening-line"
              />
            </View>
            <View style={styles.flex1}>
              <Animated.View
                key={screen.key}
                entering={hasMoved ? SCREEN_FADE_IN : undefined}
                exiting={SCREEN_FADE_OUT}
                style={[
                  StyleSheet.absoluteFill,
                  isLocked && styles.pointerEventsNone,
                ]}>
                {screen.content}
              </Animated.View>
            </View>
            <RecapOpeningPart
              part="landingRise"
              drive={drive}
              style={isOpening ? styles.pointerEventsNone : undefined}>
              <RecapFooter
                buttons={getButtons()}
                isHidden={isPlaying ? !hasNotice : false}
                isOpening={isOpening}
              />
            </RecapOpeningPart>
            {!!isPlaying && !hasNotice && (
              // Anywhere under the header ends the replay. Not for screen
              // readers: it's over by itself in a moment.
              <PressableWithoutFeedback
                accessible={false}
                tabIndex={-1}
                onPress={skipReplay}
                style={[StyleSheet.absoluteFill, styles.boxShadowNone]}
                testID="recap-skip-replay"
              />
            )}
          </View>
        </View>
        <RecapAnnouncer message={spoken.message} />
      </View>
    </ScrollView>
  );
}

MorningRecap.displayName = 'MorningRecap';

export default MorningRecap;
export type {MorningRecapProps};
