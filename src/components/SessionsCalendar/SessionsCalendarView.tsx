import React, {memo, useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Animated, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {runOnJS} from 'react-native-reanimated';
import {PressableWithFeedback} from '@components/Pressable';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PeriodHeader from '@components/PeriodHeader';
import {Calendar} from 'react-native-calendars';
import type {DateData} from 'react-native-calendars';
import type {MarkedDates} from 'react-native-calendars/src/types';
import {useOnyx} from 'react-native-onyx';
import {format, parseISO, startOfMonth} from 'date-fns';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemePreference from '@hooks/useThemePreference';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import useStyleUtils from '@hooks/useStyleUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import Navigation from '@libs/Navigation/Navigation';
import DateUtils from '@libs/DateUtils';
import Str from '@libs/common/str';
import {timestampToDateString} from '@libs/DataHandling';
import setCalendarLocale from '@libs/setCalendarLocale';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';
import DayComponent from './DayComponent';
import type {DayComponentProps} from './types';

type SessionsCalendarViewProps = {
  /** Owning user — required to deep-link to the full-screen calendar route
   *  when the month header is tapped. Optional because hand-crafted previews
   *  (e.g. the palette picker) don't have a user context. */
  userID?: UserID;

  /** Marked dates payload to forward to react-native-calendars */
  markedDates: MarkedDates;

  /** Per-day total unit counts (used by the day cell to render the number) */
  unitsMap: Map<DateString, number>;

  /** Per-day alcohol-free run position (1-based, clamped); only alcohol-free
   *  days have an entry. Drives how deeply the day cell tints. */

  /** The visible month */
  visibleDate: DateData;

  /** Earliest selectable date (defaults to CONST.DATE.MIN_DATE) */
  minDate?: string;

  /** Latest selectable date (defaults to today) */
  maxDate?: string;

  /** Earliest tracked day ('yyyy-MM-dd'). Days before it render dimmed (like
   *  future days) but stay clickable. Styling-only — distinct from `minDate`,
   *  which gates clickability/navigation. */
  trackingStartDate?: string;

  /** Tapped-day handler; omit to make the calendar non-interactive */
  onDayPress?: (day: DateData) => void;

  /** Long-pressed-day handler; omit to disable the long-press shortcut */
  onDayLongPress?: (day: DateData) => void;

  /** Month-arrow handlers; omit (with hideArrows) to make the calendar static */
  onLeftArrowPress?: (subtractMonth: () => void) => void;
  onRightArrowPress?: (addMonth: () => void) => void;

  /** Snap the calendar back to the current month. When provided, a revert
   *  control appears in the header while the user is viewing a past month. */
  onJumpToCurrent?: () => void;

  /** Hide the month-nav buttons entirely (e.g. for an inline preview) */
  hideArrows?: boolean;

  /** Hide the month-year text header (e.g. for an inline preview) */
  hideMonthHeader?: boolean;

  /** Hide the day-name row (M T W T F S S) */
  hideDayNames?: boolean;

  /** Show an inline spinner next to the month header while older months are
   *  being fetched after a back-nav past the loaded window edge. */
  isFetchingOlderMonths?: boolean;
};

/**
 * The library finds today by `Date`, which on a phone can stay on the timezone
 * from launch. This puts it on the day `useToday` gives.
 */
function getDayState(
  state: DayComponentProps['state'],
  day: string | undefined,
  today: DateString,
  lastDay: string,
): DayComponentProps['state'] {
  if (state === 'today' && day && day !== today) {
    return day > lastDay ? 'disabled' : '';
  }
  return !state && day === today ? 'today' : state;
}

/**
 * Presentational calendar — pure props in, pixels out.
 *
 * No data fetching, no Firebase, no Onyx writes. The only side effect is
 * setting the react-native-calendars locale when the user's preferred locale
 * changes (a global library setting, not per-instance).
 *
 * The stateful orchestrator that pairs this with `useLazyMarkedDates` lives in
 * `SessionsCalendar/index.tsx`. Reuse this view directly when you need to
 * render a calendar from hand-crafted data (e.g. the palette-picker preview).
 */
function SessionsCalendarView({
  userID,
  markedDates,
  unitsMap,
  visibleDate,
  minDate,
  maxDate,
  trackingStartDate,
  onDayPress,
  onDayLongPress,
  onLeftArrowPress,
  onRightArrowPress,
  onJumpToCurrent,
  hideArrows,
  hideMonthHeader,
  hideDayNames,
  isFetchingOlderMonths,
}: SessionsCalendarViewProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const themePreference = useThemePreference();
  const [preferredLocale] = useOnyx(ONYXKEYS.NVP_PREFERRED_LOCALE);
  const locale = preferredLocale ?? CONST.LOCALES.DEFAULT;
  // Localizes the month header below (date-fns ignores the global default
  // unless an explicit `locale` is passed) and, by being a dependency of
  // `renderHeader`, forces `<Calendar>` to re-render on a locale change so the
  // library re-reads its (now-updated) day-name locale too.
  const dateFnsLocale = DateUtils.getDateFnsLocale(locale);

  useEffect(() => {
    setCalendarLocale(locale);
  }, [locale]);

  const resolvedMinDate = minDate ?? CONST.DATE.MIN_DATE;
  const today = useToday();
  const todayString = timestampToDateString(today);
  const resolvedMaxDate = maxDate ?? todayString;

  const dayComponent = useCallback(
    ({date, state, marking, theme: dayTheme}: DayComponentProps) => (
      <DayComponent
        date={date}
        state={getDayState(
          state,
          date?.dateString,
          todayString,
          resolvedMaxDate,
        )}
        units={date ? unitsMap.get(date.dateString as DateString) : 0}
        marking={marking}
        theme={dayTheme}
        trackingStartDate={trackingStartDate}
        onPress={onDayPress}
        onLongPress={onDayLongPress}
      />
    ),
    [
      unitsMap,
      trackingStartDate,
      onDayPress,
      onDayLongPress,
      todayString,
      resolvedMaxDate,
    ],
  );

  // Month navigation. The library's own arrows are hidden (`hideArrows`) and
  // replaced by buttons inside the custom header, so paging via button, swipe
  // and the header all run through these two handlers and the orchestrator's
  // lazy-load path. The `subtractMonth/addMonth` callback the handlers take
  // is the lib's internal cursor updater, irrelevant here since `current` is
  // driven by `visibleDate`, so a no-op is passed.
  const visibleMonthStart = useMemo(
    () => startOfMonth(new Date(visibleDate.timestamp)),
    [visibleDate.timestamp],
  );
  const canGoToPreviousMonth =
    !!onLeftArrowPress &&
    visibleMonthStart > startOfMonth(parseISO(resolvedMinDate));
  const canGoToNextMonth =
    !!onRightArrowPress &&
    visibleMonthStart < startOfMonth(parseISO(resolvedMaxDate));
  const goToPreviousMonth = useCallback(() => {
    if (!canGoToPreviousMonth || !onLeftArrowPress) {
      return;
    }
    onLeftArrowPress(() => {});
  }, [canGoToPreviousMonth, onLeftArrowPress]);
  const goToNextMonth = useCallback(() => {
    if (!canGoToNextMonth || !onRightArrowPress) {
      return;
    }
    onRightArrowPress(() => {});
  }, [canGoToNextMonth, onRightArrowPress]);

  // Custom header: the shared `PeriodHeader` (month label leading, the revert
  // control / older-months spinner and the two nav buttons trailing). Keeping
  // the header always-customized (not just when fetching) avoids a layout jump
  // between native-header and custom-header rendering.
  // The lib passes an `XDate` (no published d.ts; treated as `any` here), set to
  // midnight in UTC. Its own year and month are the grid's; its epoch isn't: in
  // the Americas that is still the day before, on the 1st the month before.
  const isHeaderTappable = !!userID;

  const onHeaderPress = useCallback(() => {
    if (!userID) {
      return;
    }
    // The fullscreen calendar never scrolls past the last day's month.
    const visible = new Date(visibleDate.timestamp);
    const lastDay = parseISO(resolvedMaxDate);
    const monthYear = format(visible > lastDay ? lastDay : visible, 'yyyy-MM');
    Navigation.navigate(
      ROUTES.SESSIONS_CALENDAR_FULLSCREEN.getRoute(userID, monthYear),
    );
  }, [userID, visibleDate.timestamp, resolvedMaxDate]);

  const isCurrentMonth = useMemo(
    () =>
      startOfMonth(new Date(visibleDate.timestamp)).getTime() ===
      startOfMonth(today).getTime(),
    [visibleDate.timestamp, today],
  );
  // The revert control only makes sense once the user has paged off the
  // current month, and only when the host wired up a jump handler.
  const showRevert = !!onJumpToCurrent && !isCurrentMonth;

  // Fade the revert control in whenever it (re)appears — mirrors the
  // jump-to-latest treatment on the Statistics range navigator.
  const [revertOpacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!showRevert) {
      return;
    }
    revertOpacity.setValue(0);
    Animated.timing(revertOpacity, {
      toValue: 1,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [showRevert, revertOpacity]);

  const renderHeader = useCallback(
    (date?: {getFullYear(): number; getMonth(): number}) => {
      if (hideMonthHeader || !date) {
        return null;
      }
      // Capitalize the first letter so Czech's lowercase abbreviated months
      // ("čvn") match the English convention ("Jun"). No-op for English.
      const formatted = Str.UCFirst(
        format(
          new Date(date.getFullYear(), date.getMonth()),
          CONST.DATE.MONTH_YEAR_ABBR_FORMAT,
          {locale: dateFnsLocale},
        ),
      );
      // Side slot holds at most one of: the older-months spinner (priority) or
      // the revert control. Computed up front to avoid a nested ternary in JSX.
      let sideSlot: React.ReactNode = null;
      if (isFetchingOlderMonths) {
        sideSlot = <ActivityIndicator size="small" color={theme.spinner} />;
      } else if (showRevert) {
        sideSlot = (
          <Animated.View style={StyleUtils.getOpacityStyle(revertOpacity)}>
            <PressableWithFeedback
              onPress={onJumpToCurrent}
              role={CONST.ROLE.BUTTON}
              accessibilityLabel={translate(
                'sessionsCalendar.jumpToCurrentMonth',
              )}
              // Auto-pad the small pill out to the minimum touch target without
              // growing its visual size.
              shouldUseAutoHitSlop
              style={styles.periodHeaderRevert}>
              <Icon
                src={KirokuIcons.RotateLeft}
                fill={theme.textReversed}
                width={14}
                height={14}
              />
            </PressableWithFeedback>
          </Animated.View>
        );
      }
      return (
        <PeriodHeader
          label={formatted}
          onPressLabel={isHeaderTappable ? onHeaderPress : undefined}
          sideSlot={sideSlot}
          onPrevious={goToPreviousMonth}
          onNext={goToNextMonth}
          canGoPrevious={canGoToPreviousMonth}
          canGoNext={canGoToNextMonth}
          hideNavButtons={hideArrows}
          // The calendar library wraps the custom header in its own row; grow to
          // fill it and inset by 4 so the label sits flush with the first tile
          // column and the last nav button with the last.
          style={[styles.flex1, styles.ph1]}
        />
      );
    },
    [
      StyleUtils,
      dateFnsLocale,
      hideMonthHeader,
      hideArrows,
      isFetchingOlderMonths,
      isHeaderTappable,
      onHeaderPress,
      onJumpToCurrent,
      showRevert,
      revertOpacity,
      translate,
      canGoToPreviousMonth,
      canGoToNextMonth,
      goToPreviousMonth,
      goToNextMonth,
      styles.flex1,
      styles.ph1,
      styles.periodHeaderRevert,
      theme.spinner,
      theme.textReversed,
    ],
  );

  // Side-swipe → change month. The library's built-in `enableSwipeMonths` is
  // off because it bypasses the orchestrator's lazy-load hook; the swipe feeds
  // the same handlers as the header buttons so the same prefetch path fires.
  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        // Activate only after clear horizontal intent so day-cell taps and
        // scroll-locked vertical pans still win uncontested.
        .activeOffsetX([-15, 15])
        .failOffsetY([-20, 20])
        .onEnd(e => {
          'worklet';

          const SWIPE_THRESHOLD = 60;
          const VELOCITY_THRESHOLD = 400;
          if (
            e.translationX < -SWIPE_THRESHOLD ||
            e.velocityX < -VELOCITY_THRESHOLD
          ) {
            runOnJS(goToNextMonth)();
          } else if (
            e.translationX > SWIPE_THRESHOLD ||
            e.velocityX > VELOCITY_THRESHOLD
          ) {
            runOnJS(goToPreviousMonth)();
          }
        }),
    [goToPreviousMonth, goToNextMonth],
  );

  return (
    <GestureDetector gesture={swipeGesture}>
      <View collapsable={false}>
        <Calendar
          // Remount on theme change only — belt-and-suspenders for the lib's
          // first-mount stylesheet snapshot (patched in
          // `patches/react-native-calendars+*.patch`). The month must NOT be
          // in this key: a key change unmounts + remounts the grid, blanking it
          // for a frame — that remount was the month-paging flicker on the
          // home/profile calendars.
          key={themePreference}
          // Drive the visible month from `initialDate`, not `current`. The lib
          // seeds its internal cursor from `current` only once (initial
          // `useState`) and never reacts to later `current` changes, but it
          // *does* run a `useEffect([initialDate])` that pushes prop updates
          // into that cursor. So both paths stay in sync without a remount:
          // arrow presses (which also call the lib's `subtractMonth`/`addMonth`)
          // and swipes (which only update `visibleDate` → `initialDate`).
          initialDate={visibleDate.dateString}
          dayComponent={dayComponent}
          minDate={resolvedMinDate}
          maxDate={resolvedMaxDate}
          monthFormat={CONST.DATE.MONTH_YEAR_ABBR_FORMAT}
          markedDates={markedDates}
          markingType="period"
          firstDay={CONST.WEEK_STARTS_ON}
          enableSwipeMonths={false}
          // The library's edge arrows are always hidden; month paging lives in
          // the custom header (`PeriodHeader`) so it can sit next to the
          // revert control without the arrows' hit-slop swallowing its taps.
          hideArrows
          hideDayNames={hideDayNames}
          renderHeader={renderHeader}
          disableAllTouchEventsForDisabledDays
          style={styles.sessionsCalendarContainer}
          theme={StyleUtils.getSessionsCalendarStyle()}
          // Forwarded to the library's CalendarHeader (Kiroku patch). The
          // weekday-name row reads the global calendar locale; passing `locale`
          // re-triggers that read so the day names re-localize on a switch.
          locale={locale}
        />
      </View>
    </GestureDetector>
  );
}

SessionsCalendarView.displayName = 'SessionsCalendarView';
export default memo(SessionsCalendarView);
export type {SessionsCalendarViewProps};
