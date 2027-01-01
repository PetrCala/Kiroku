import {useCallback, useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {useOnyx} from 'react-native-onyx';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import DayDrillDownSheet from '@components/SessionsCalendar/DayDrillDownSheet';
import {useFirebase} from '@context/global/FirebaseContext';
import {timestampToDateString} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import {getSessionDay, getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getDaySessions, isLeftOver} from '@libs/HomeDayMenu';
import {getSessionEntries} from '@libs/SessionEntries';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import {formatDay, formatTime, shiftDay} from '@libs/ZonedTime';
import Str from '@libs/common/str';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId, DrinkingSessionList} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import {useIsLeavingLiveSession} from './useIsLeavingSession';
import useLocalize from './useLocalize';
import useNow from './useNow';
import useOpenDay from './useOpenDay';
import useOwnDayStartHour from './useOwnDayStartHour';
import useStartSession, {showSessionsUnavailableAlert} from './useStartSession';
import useToday from './useToday';

const {PLUS_OTHER_DAY, PLUS_TODAY, PLUS_YESTERDAY} = CONST.SESSION.OPENED_FROM;

type HomeDayMenu = {
  /** The rows of the menu that asks which day it was */
  menuItems: PopoverMenuItem[];

  /** Whether the button opens the running session now, for a screen reader */
  isOpeningRunningSession: boolean;

  /**
   * Opens the running session, unless there's none or it looks left over.
   * Returns whether it did: when it didn't, the menu is next.
   */
  openRunningSession: () => boolean;

  /** The sessions of a day that has several, to render next to the menu */
  dayList: ReactNode;
};

/**
 * Whether a day has a stored session besides the live one. That one is left out
 * because this goes through everything the user has logged, and it changes with
 * each drink.
 */
function useHasOtherSession(
  day: DateString,
  sessions: DrinkingSessionList | undefined,
  liveSessionId: DrinkingSessionId | undefined,
  dayStartHour: DayStartHour,
): boolean {
  return useMemo(
    () =>
      Object.keys(getDaySessions(day, sessions, undefined, dayStartHour)).some(
        sessionId => sessionId !== liveSessionId,
      ),
    [day, sessions, liveSessionId, dayStartHour],
  );
}

/**
 * What the start button on Home does with `HOME_DAY_MENU`
 * (docs/home-day-menu.md, 1).
 */
function useHomeDayMenu(isEnabled: boolean): HomeDayMenu {
  const {auth} = useFirebase();
  const {translate, preferredLocale} = useLocalize();
  const today = timestampToDateString(useToday());
  const yesterday = shiftDay(today, -1);
  const dayStartHour = useOwnDayStartHour();
  const preferences = useCurrentUserPreferences();
  const sessions = useCurrentUserDrinkingSessions();
  const [liveSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  // A shared session the user is leaving is over for them.
  const isLeavingLiveSession = useIsLeavingLiveSession();
  const runningSession =
    liveSession?.ongoing && !isLeavingLiveSession ? liveSession : undefined;
  const now = useNow(isEnabled && !!runningSession);
  const [pressedAt, setPressedAt] = useState(0);
  const {startLiveDrinkingSession, createEditDrinkingSession} =
    useStartSession();

  const [listDay, setListDay] = useState<DateString | null>(null);
  const [isListVisible, setIsListVisible] = useState(false);
  const openList = useCallback((day: DateString) => {
    setListDay(day);
    setIsListVisible(true);
  }, []);
  const closeList = useCallback(() => setIsListVisible(false), []);
  const openDay = useOpenDay({sessions, dayStartHour, onOpenList: openList});

  const sayDay = (day: DateString, pattern: string) =>
    Str.UCFirst(
      formatDay(day, pattern, DateUtils.getDateFnsLocale(preferredLocale)),
    );

  const openRunningSession = () => {
    // By the clock at the press: the last render can be hours old. Kept for the
    // rows, which would otherwise wait for the next minute.
    const pressTime = Date.now();
    setPressedAt(pressTime);
    if (
      !runningSession ||
      isLeftOver(runningSession, pressTime, getDeviceTimezone())
    ) {
      return false;
    }
    startLiveDrinkingSession(PLUS_TODAY).catch(() => {});
    return true;
  };

  // The one the user is leaving is still on its day.
  const liveSessionId = liveSession?.ongoing ? liveSession.id : undefined;
  const liveDay = liveSession?.ongoing
    ? getSessionDay(liveSession, dayStartHour)
    : undefined;
  const isOtherSessionOnYesterday = useHasOtherSession(
    yesterday,
    isEnabled ? sessions : undefined,
    liveSessionId,
    dayStartHour,
  );

  const userID = auth.currentUser?.uid;

  if (!isEnabled) {
    return {
      menuItems: [],
      isOpeningRunningSession: false,
      openRunningSession: () => false,
      dayList: null,
    };
  }

  const isRunningLeftOver =
    !!runningSession &&
    isLeftOver(runningSession, Math.max(now, pressedAt), getDeviceTimezone());
  const isRunningFromYesterday = !!runningSession && liveDay === yesterday;

  const openYesterday = () => {
    if (isRunningFromYesterday) {
      startLiveDrinkingSession(PLUS_YESTERDAY).catch(() => {});
      return;
    }
    if (sessions === undefined) {
      showSessionsUnavailableAlert(translate);
      return;
    }
    openDay(yesterday, PLUS_YESTERDAY);
  };

  const describeYesterday = () => {
    if (runningSession && isRunningFromYesterday) {
      const lastDrink = getSessionEntries(runningSession).at(-1);
      return lastDrink
        ? translate('startSession.dayMenu.stillRunning', {
            time: formatTime(lastDrink.ts, getSessionTimezone(runningSession)),
          })
        : translate('startSession.dayMenu.stillRunningNoDrinks');
    }
    return translate(
      isOtherSessionOnYesterday || liveDay === yesterday
        ? 'startSession.dayMenu.yesterdayLoggedDescription'
        : 'startSession.dayMenu.yesterdayDescription',
      {day: sayDay(yesterday, translate('startSession.dayMenu.dayFormat'))},
    );
  };

  const describeToday = () => {
    if (isRunningLeftOver && liveDay) {
      return translate('startSession.dayMenu.endFirst', {
        day: sayDay(liveDay, translate('startSession.dayMenu.shortDayFormat')),
      });
    }
    // One that came from another device while the menu was open.
    return runningSession
      ? translate('startSession.openRunningSession')
      : translate('startSession.dayMenu.todayDescription', {
          day: sayDay(today, translate('startSession.dayMenu.dayFormat')),
        });
  };

  const menuItems: PopoverMenuItem[] = [
    {
      label: translate('startSession.dayMenu.title'),
      icon: KirokuIcons.Stopwatch,
      text: translate('startSession.dayMenu.today'),
      description: describeToday(),
      onSelected: () => {
        startLiveDrinkingSession(PLUS_TODAY).catch(() => {});
      },
    },
    {
      icon: KirokuIcons.History,
      text: translate('startSession.dayMenu.yesterday'),
      description: describeYesterday(),
      onSelected: openYesterday,
    },
    {
      icon: KirokuIcons.Calendar,
      text: translate('startSession.dayMenu.anotherDay'),
      description: translate('startSession.dayMenu.anotherDayDescription'),
      onSelected: () => {
        createEditDrinkingSession(PLUS_OTHER_DAY).catch(() => {});
      },
    },
  ].map(item => ({
    ...item,
    isLabelHoverable: false,
    numberOfLinesDescription: 2,
  }));

  return {
    menuItems,
    isOpeningRunningSession: !!runningSession && !isRunningLeftOver,
    openRunningSession,
    // Mounted from the first time it's needed, and then kept, so that it can
    // close with its animation and come back after one of its sessions.
    dayList:
      listDay && userID && preferences ? (
        <DayDrillDownSheet
          userID={userID}
          isVisible={isListVisible}
          onClose={closeList}
          date={listDay}
          drinkingSessionData={sessions}
          preferences={preferences}
          canEdit
        />
      ) : null,
  };
}

export default useHomeDayMenu;
