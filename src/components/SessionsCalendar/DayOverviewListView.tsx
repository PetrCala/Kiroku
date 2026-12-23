import React, {memo, useCallback, useEffect, useMemo, useRef} from 'react';
import {ActivityIndicator, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import type {FlashListRef} from '@shopify/flash-list';
import {format} from 'date-fns';
import lodashDebounce from 'lodash/debounce';
import Text from '@components/Text';
import DrinkingSessionOverview from '@components/DrinkingSessionOverview';
import useSessionMenu from '@components/SessionMenu/useSessionMenu';
import SwipeBackGestureDetector from '@components/SwipeBackGestureDetector';
import {closeOpenSwipeRow} from '@components/SwipeToRevealRow/openSwipeRow';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {dateStringToDate} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import Str from '@libs/common/str';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import CONST from '@src/CONST';
import type {Preferences} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type DrinkingSessionKeyValue from '@src/types/utils/databaseUtils';

// Trigger an older-window fetch once the lowest visible item is within this
// many items of the top of the list (index 0). Generous so the parent's
// prefetch starts well before the user reaches the loaded floor. Mirrors the
// week-list view's `LOAD_AHEAD_BUFFER_WEEKS`.
const LOAD_AHEAD_BUFFER_ITEMS = 12;

// Debounce the "last viewed day" Onyx write so a fast scroll fires one write at
// rest rather than on every viewability tick.
const LAST_VIEWED_DEBOUNCE_MS = 250;

// Mirrors the week-list view: a stable config so RN doesn't complain about
// changing viewability handlers on the fly.
const VIEWABILITY_CONFIG = {itemVisiblePercentThreshold: 50};

// Fraction of the window height left empty below the last (newest) day, so the
// bottom-edge day has room to scroll toward center instead of clamping to the
// bottom. Less than 0.5 keeps the newest session sitting a touch below center
// rather than floating up into the top two-thirds. Tune here.
const BOTTOM_SPACER_RATIO = 0.4;

type DayHeaderItem = {
  kind: 'dayHeader';
  key: string;
  dayKey: DateString;
  units: number;
};

type SessionRowItem = {
  kind: 'session';
  key: string;
  dayKey: DateString;
  entry: DrinkingSessionKeyValue;
};

type ListItem = DayHeaderItem | SessionRowItem;

type DayOverviewListViewProps = {
  /** Sessions grouped by day ('YYYY-MM-DD' keys), within the loaded window. */
  sessionEntriesByDay: Map<DateString, DrinkingSessionKeyValue[]>;
  /** Per-day total unit counts, keyed by `DateString`. */
  unitsMap: Map<DateString, number>;
  /** Preferences driving the session tiles' color/unit computation. */
  preferences: Preferences;
  /** False once the loaded window reaches the user's earliest session — stops
   *  the older-fetch trigger and hides the "loading older" header. */
  canLoadOlder?: boolean;
  /** True while the data fetcher is widening the loaded window; renders a
   *  "Loading older months…" row at the top of the list. */
  isFetchingOlderMonths?: boolean;
  /** Called when the user scrolls within `LOAD_AHEAD_BUFFER_ITEMS` of the top;
   *  receives the earliest visible day so the parent can decide whether to
   *  widen the loaded window. */
  onRequestOlder?: (earliestVisible: Date) => void;
  /** Day ('YYYY-MM-DD') to land on at first render. Falls back to the nearest
   *  session day at-or-before it when the exact day has no sessions. */
  initialDay?: DateString;
  /** Fires once the initial scroll has been applied (or determined that no
   *  scroll is needed). The parent screen uses this to unhide the list. */
  onInitialScrollReady?: () => void;
  /** Debounced report of the center-most visible day as the user scrolls — the
   *  screen uses it to open the add-session picker on the viewed month. */
  onVisibleDayChange?: (day: DateString) => void;
  /** Render the session tiles non-interactively (viewing another user's
   *  history). */
  isReadOnly?: boolean;
  /** Records the day the viewer is looking at (debounced) into the viewed user's
   *  own per-user last-viewed slot, so backing out restores that user's calendar
   *  position. Per-user keyed by the parent, so it never repoints another user's
   *  calendar (Rule 2). */
  onRecordLastViewedDay?: (day: DateString) => void;
  /** Dismisses the day-overview modal on a rightward swipe. Omitted in the
   *  embedded (compact calendar) usages where there's no modal to dismiss. */
  onSwipeBack?: () => void;
};

/**
 * Continuous, all-days scroll of the user's drinking sessions.
 *
 * One vertical list: a header per day (date + total units), followed by that
 * day's session tiles. Headers scroll with the content (not pinned) so the
 * focused day's label stays next to its session after the centering scroll.
 * Oldest day first, newest at the bottom — scrolling UP walks back in time and
 * lazily widens the loaded window, matching the `SessionsCalendarWeekListView`
 * direction.
 */
function DayOverviewListView({
  sessionEntriesByDay,
  unitsMap,
  preferences,
  canLoadOlder,
  isFetchingOlderMonths,
  onRequestOlder,
  initialDay,
  onInitialScrollReady,
  onVisibleDayChange,
  onRecordLastViewedDay,
  isReadOnly,
  onSwipeBack,
}: DayOverviewListViewProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const drinkProfile = useDrinkProfile();
  const {openMenu, menu} = useSessionMenu();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  // Explicit date-fns locale for the day-header labels (date-fns ignores the
  // global default unless `locale` is passed).
  const dateFnsLocale = DateUtils.getDateFnsLocale(preferredLocale);
  const {windowHeight} = useWindowDimensions();

  // Room below the newest session so `scrollToIndex({viewPosition: 0.5})` can
  // pull a bottom-edge day toward center instead of clamping it to the bottom.
  // See `BOTTOM_SPACER_RATIO` for the amount. With nothing to scroll there is
  // no bottom edge to pull up, and the spacer would push the empty state off
  // center, so the container just grows to the viewport instead.
  const hasSessions = sessionEntriesByDay.size > 0;
  const contentContainerStyle = useMemo(
    () =>
      hasSessions
        ? [
            // Here, and not around the list: a row that's swiped aside leaves
            // at the edge of the screen instead of being cut off short of it.
            styles.ph2,
            StyleUtils.getPaddingBottom(
              Math.round(windowHeight * BOTTOM_SPACER_RATIO),
            ),
          ]
        : styles.flexGrow1,
    [StyleUtils, hasSessions, styles.flexGrow1, styles.ph2, windowHeight],
  );

  // Flatten the day→sessions map into a single list: each day emits a header
  // followed by its sessions (chronological within the day). Build a
  // 'YYYY-MM-DD' → header-index map in the same pass for the initial-scroll
  // lookup. Days are ascending (oldest first, newest at the bottom).
  const {items, dayHeaderIndexByDay, sortedDayKeys} = useMemo(() => {
    const out: ListItem[] = [];
    const headerIndex = new Map<DateString, number>();
    const days = Array.from(sessionEntriesByDay.keys()).sort();

    days.forEach(dayKey => {
      headerIndex.set(dayKey, out.length);
      out.push({
        kind: 'dayHeader',
        key: `header-${dayKey}`,
        dayKey,
        units: unitsMap.get(dayKey) ?? 0,
      });
      const entries = [...(sessionEntriesByDay.get(dayKey) ?? [])].sort(
        (a, b) => (a.session.start_time ?? 0) - (b.session.start_time ?? 0),
      );
      entries.forEach(entry => {
        out.push({
          kind: 'session',
          key: `session-${entry.sessionId}`,
          dayKey,
          entry,
        });
      });
    });

    return {
      items: out,
      dayHeaderIndexByDay: headerIndex,
      sortedDayKeys: days,
    };
  }, [sessionEntriesByDay, unitsMap]);

  // Resolve the row to land on. Exact day if it has sessions, else the nearest
  // session day at-or-before it (days are ascending, so the largest key <=
  // target is the nearest). `undefined` until the loaded window includes a
  // matching day — the apply-scroll effect waits for `items` to widen.
  const targetIndex = useMemo(() => {
    if (!initialDay) {
      return undefined;
    }
    const exact = dayHeaderIndexByDay.get(initialDay);
    if (exact !== undefined) {
      return exact;
    }
    let fallbackDay: DateString | undefined;
    for (const day of sortedDayKeys) {
      if (day <= initialDay) {
        fallbackDay = day;
      } else {
        break;
      }
    }
    return fallbackDay ? dayHeaderIndexByDay.get(fallbackDay) : undefined;
  }, [initialDay, dayHeaderIndexByDay, sortedDayKeys]);

  const listRef = useRef<FlashListRef<ListItem>>(null);
  const hasAppliedInitialScrollRef = useRef(false);
  // FlashList v2 renders nothing on its first cycle: it measures itself and its
  // rows, then fires `onLoad`. Only after that are the real row heights known.
  // The initial centering scroll must wait for it — applied earlier (e.g. in a
  // mount effect, as this used to do) it runs against v2's 200px-per-row
  // default estimate, lands at the wrong offset, and on Android leaves the list
  // blank until a manual scroll re-engages the renderer (the reported bug).
  // This flips true in `onLoad`.
  const hasLoadedRef = useRef(false);
  // Whether the user has actually dragged the list. Until they do, the only
  // scroll is our programmatic centering, so there's no new position to sync —
  // gating the write on a real drag keeps an open-and-close-without-moving a
  // no-op, so the compact calendar returns to the month the user came from.
  const hasUserScrolledRef = useRef(false);
  const onScrollBeginDrag = useCallback(() => {
    hasUserScrolledRef.current = true;
    closeOpenSwipeRow();
  }, []);

  // Apply the one-time initial scroll, then reveal the list (via
  // `onInitialScrollReady`). Runs only once `onLoad` has fired, so the scroll
  // is computed against measured rows: `scrollToIndex` steps toward the target,
  // measuring rows along the way (so it lands precisely) and re-engaging the
  // renderer (so Android actually paints). Revealing only after the returned
  // promise settles avoids a visible jump. Idempotent — safe to call from both
  // `onLoad` and the data-widening effect below.
  const maybeApplyInitialScroll = useCallback(() => {
    if (hasAppliedInitialScrollRef.current) {
      return;
    }
    // Empty list: nothing to scroll or measure — and FlashList v2 doesn't fire
    // `onLoad` for empty data — so reveal immediately (the ListEmptyComponent
    // is what shows). Waiting on a layout signal that never arrives would hang
    // the screen on its skeleton.
    if (items.length === 0) {
      hasAppliedInitialScrollRef.current = true;
      onInitialScrollReady?.();
      return;
    }
    // Everything below scrolls, so it needs measured rows: wait for the first
    // layout (`onLoad`). Applied earlier it would scroll against v2's default
    // row estimate and leave the list blank on Android until a manual scroll.
    if (!hasLoadedRef.current) {
      return;
    }
    // Scroll, then reveal once the scroll settles (avoids a visible jump). Falls
    // back to an immediate reveal if the ref somehow isn't attached, so the
    // screen never hangs on its skeleton waiting for a scroll that can't run.
    const reveal = () => onInitialScrollReady?.();
    const list = listRef.current;
    const scrollThenReveal = (index: number, viewPosition?: number) => {
      hasAppliedInitialScrollRef.current = true;
      if (list) {
        list
          .scrollToIndex({index, animated: false, viewPosition})
          .then(reveal, reveal);
      } else {
        reveal();
      }
    };
    if (targetIndex !== undefined) {
      // Center the focused day in the viewport (context above and below). The
      // list's bottom padding (`contentContainerStyle`) gives the newest day
      // room to settle at center rather than clamping to the bottom edge. The
      // oldest day (no top padding) and short lists still land toward the top.
      scrollThenReveal(targetIndex, 0.5);
      return;
    }
    // No resolved target: either no focused day was requested, or the requested
    // day is outside the loaded window and can't be loaded (window already
    // covers the user's earliest session). Land on the newest sessions
    // (bottom), matching `initialScrollIndex`'s fallback, and reveal.
    if (!initialDay || canLoadOlder === false) {
      scrollThenReveal(items.length - 1);
    }
    // Otherwise the focused day isn't loaded yet — wait for the orchestrator to
    // widen the window; the effect below re-fires as `items` grows.
  }, [
    targetIndex,
    initialDay,
    canLoadOlder,
    items.length,
    onInitialScrollReady,
  ]);

  const handleListLoad = useCallback(() => {
    hasLoadedRef.current = true;
    maybeApplyInitialScroll();
  }, [maybeApplyInitialScroll]);

  // Re-attempt the initial scroll when the loaded window widens (older months
  // arriving can make a previously-out-of-range focused day resolvable). No-op
  // until `onLoad` has set `hasLoadedRef`.
  useEffect(() => {
    maybeApplyInitialScroll();
  }, [maybeApplyInitialScroll]);

  // Record the day the user is looking at so the home/profile calendar can
  // sync to it on back-navigation, and report it to the screen (for the
  // add-session picker). Debounced; reads the top-most visible item on each
  // viewability change.
  const recordVisibleDay = useMemo(
    () =>
      lodashDebounce((day: DateString) => {
        // The parent binds the write to the viewed user's own per-user slot, so
        // this records for the signed-in user and friends alike, with no
        // cross-user leak (Rule 2).
        onRecordLastViewedDay?.(day);
        onVisibleDayChange?.(day);
      }, LAST_VIEWED_DEBOUNCE_MS),
    [onVisibleDayChange, onRecordLastViewedDay],
  );
  useEffect(() => () => recordVisibleDay.cancel(), [recordVisibleDay]);

  // Older sessions live at the top (ascending order), so we lazy-load when the
  // lowest visible index nears index 0 — the mirror image of the week-list's
  // near-top trigger. The same handler records the top-most visible day.
  const onViewableItemsChanged = useCallback(
    ({viewableItems}: {viewableItems: Array<{index: number | null}>}) => {
      const visibleIndices = viewableItems
        .map(item => item.index)
        .filter((index): index is number => index !== null)
        .sort((a, b) => a - b);
      if (visibleIndices.length === 0) {
        return;
      }
      const minIndex = visibleIndices[0];

      // Sync the *center-most* visible day (not the top-most): the screen opens
      // with the focused day centered (`viewPosition: 0.5`), so the centered
      // day is the one the user perceives they're on. Recording that — rather
      // than the older day clipped at the top edge — makes back-navigation land
      // the compact calendar on the matching month. Only once the user has
      // actually scrolled — otherwise an open-and-close without moving would
      // overwrite the day the user came from.
      if (hasUserScrolledRef.current) {
        const centerIndex =
          visibleIndices[Math.floor(visibleIndices.length / 2)];
        const centerItem = items[centerIndex];
        if (centerItem) {
          recordVisibleDay(centerItem.dayKey);
        }
      }

      if (!onRequestOlder || !canLoadOlder) {
        return;
      }
      if (minIndex > LOAD_AHEAD_BUFFER_ITEMS) {
        return;
      }
      // The earliest visible day is the top-most visible item's day.
      const earliest = items[minIndex];
      if (earliest) {
        onRequestOlder(dateStringToDate(earliest.dayKey));
      }
    },
    [items, onRequestOlder, canLoadOlder, recordVisibleDay],
  );

  const renderItem = useCallback(
    (args: {item: ListItem}) => {
      const {item} = args;
      if (item.kind === 'dayHeader') {
        // Capitalize the first letter so Czech's lowercase abbreviated months
        // ("čvn") match the English convention ("Jun"). No-op for English.
        const label = Str.UCFirst(
          format(
            dateStringToDate(item.dayKey),
            CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT,
            {
              locale: dateFnsLocale,
            },
          ),
        );
        return (
          <View style={styles.sessionsCalendarMonthLabel}>
            <Text style={styles.sessionsCalendarMonthLabelText}>{label}</Text>
            <View style={styles.sessionsCalendarMonthLabelRule} />
            {item.units > 0 && (
              <Text style={styles.sessionsCalendarMonthLabelTotal}>
                {translate('calendar.dayTotalUnits', {
                  unitCount: roundToTwoDecimalPlaces(item.units),
                })}
              </Text>
            )}
          </View>
        );
      }
      return (
        <DrinkingSessionOverview
          sessionId={item.entry.sessionId}
          session={item.entry.session}
          readOnly={isReadOnly}
          enableLongPressToEdit
          onOpenMenu={openMenu}
          preferences={preferences}
          drinkProfile={drinkProfile}
        />
      );
    },
    [
      preferences,
      drinkProfile,
      isReadOnly,
      openMenu,
      translate,
      dateFnsLocale,
      styles.sessionsCalendarMonthLabel,
      styles.sessionsCalendarMonthLabelText,
      styles.sessionsCalendarMonthLabelRule,
      styles.sessionsCalendarMonthLabelTotal,
    ],
  );

  const keyExtractor = useCallback((item: ListItem) => item.key, []);

  // Distinct recycling pools (and per-type size estimates) for the two row
  // shapes — day headers are far shorter than session tiles, so a shared pool
  // would recycle a header view into a session row (and vice versa), thrashing
  // layout. v2 keys its running height estimate by type, so this also sharpens
  // the offset math that `initialScrollIndex`/`scrollToIndex` rely on.
  const getItemType = useCallback((item: ListItem) => item.kind, []);

  // Sits above the oldest loaded day (the top of the list) — only while an
  // older-data fetch is in flight, signaling "more on the way".
  const listHeader = useMemo(() => {
    if (!isFetchingOlderMonths || !canLoadOlder) {
      return null;
    }
    return (
      <View style={styles.sessionsCalendarLoadingRow}>
        <ActivityIndicator size="small" color={theme.spinner} />
        <Text style={styles.sessionsCalendarLoadingRowText}>
          {translate('calendar.loadingOlderMonths')}
        </Text>
      </View>
    );
  }, [
    isFetchingOlderMonths,
    canLoadOlder,
    styles.sessionsCalendarLoadingRow,
    styles.sessionsCalendarLoadingRowText,
    theme.spinner,
    translate,
  ]);

  const listEmpty = useMemo(
    () => (
      <View style={[styles.flex1, styles.justifyContentCenter, styles.p5]}>
        <Text style={[styles.textSupporting, styles.textAlignCenter]}>
          {translate('dayOverviewScreen.noDrinkingSessions')}
        </Text>
      </View>
    ),
    [
      styles.flex1,
      styles.justifyContentCenter,
      styles.p5,
      styles.textSupporting,
      styles.textAlignCenter,
      translate,
    ],
  );

  // Land on the focused day, otherwise on the newest sessions (bottom).
  const initialScrollIndex = targetIndex ?? Math.max(0, items.length - 1);

  return (
    <>
      <SwipeBackGestureDetector onSwipeBack={onSwipeBack}>
        <FlashList
          ref={listRef}
          data={items}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          getItemType={getItemType}
          initialScrollIndex={initialScrollIndex}
          contentContainerStyle={contentContainerStyle}
          showsVerticalScrollIndicator
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          onLoad={handleListLoad}
          onScrollBeginDrag={onScrollBeginDrag}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={VIEWABILITY_CONFIG}
        />
      </SwipeBackGestureDetector>
      {menu}
    </>
  );
}

DayOverviewListView.displayName = 'DayOverviewListView';
export default memo(DayOverviewListView);
export type {DayOverviewListViewProps};
