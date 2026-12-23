import {
  addMonths,
  endOfDay,
  endOfMonth,
  getYear,
  isSameDay,
  setMonth,
  setYear,
  startOfDay,
  startOfMonth,
  subMonths,
} from 'date-fns';
import {FlashList} from '@shopify/flash-list';
import type {FlashListRef} from '@shopify/flash-list';
import React, {useCallback, useRef, useState} from 'react';
import {View} from 'react-native';
import generateMonthMatrix from '@components/DatePicker/CalendarPicker/generateMonthMatrix';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PeriodNavButton} from '@components/PeriodHeader';
import PressableWithFeedback from '@components/Pressable/PressableWithFeedback';
import PressableWithoutFeedback from '@components/Pressable/PressableWithoutFeedback';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DateUtils from '@libs/DateUtils';
import Str from '@libs/common/str';
import CONST from '@src/CONST';
import type {CalendarProps, CalendarView} from './types';

/**
 * Unified calendar grid powering both the single-date and date-range pickers.
 * The month view steps months via the shared round nav buttons at the header's
 * edges; tapping the centered title opens
 * an Apple-style year overview (months in 3 columns, scrolled vertically) so any
 * month is one tap away.
 */
function Calendar(props: CalendarProps) {
  const themeStyles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {preferredLocale} = useLocalize();

  const minDate =
    props.minDate ?? setYear(new Date(), CONST.CALENDAR_PICKER.MIN_YEAR);
  const maxDate =
    props.maxDate ?? setYear(new Date(), CONST.CALENDAR_PICKER.MAX_YEAR);

  const seed = props.mode === 'range' ? props.initialStart : props.initialDate;
  const [view, setView] = useState<CalendarView>('month');
  const [monthView, setMonthView] = useState<Date>(() => startOfMonth(seed));
  const [selected, setSelected] = useState<Date | null>(
    props.mode === 'single' ? props.initialDate : null,
  );
  const [anchor, setAnchor] = useState<Date | null>(
    props.mode === 'range' ? props.initialStart : null,
  );
  const [endDate, setEndDate] = useState<Date | null>(
    props.mode === 'range' ? props.initialEnd : null,
  );

  const monthNames = DateUtils.getMonthNames(preferredLocale).map(month =>
    Str.recapitalize(month),
  );
  const monthShortNames = DateUtils.getMonthShortNames(preferredLocale).map(
    month => Str.recapitalize(month),
  );
  const dayShortNames = DateUtils.getDayShortNames(preferredLocale).map(day =>
    Str.recapitalize(day),
  );
  // `getDayShortNames` is Sunday-first; rotate to the app's week start so the
  // header aligns with the Monday-first day grid.
  const firstDay = CONST.WEEK_STARTS_ON % 7;
  const daysOfWeek = [
    ...dayShortNames.slice(firstDay),
    ...dayShortNames.slice(0, firstDay),
  ];

  const handleDayPress = (day: number) => {
    const picked = new Date(monthView.getFullYear(), monthView.getMonth(), day);

    if (props.mode === 'single') {
      setSelected(picked);
      props.onChangeSingle(startOfDay(picked));
      return;
    }

    if (anchor !== null && endDate === null) {
      // Second tap completes the range.
      const [start, end] =
        picked >= anchor
          ? [startOfDay(anchor), endOfDay(picked)]
          : [startOfDay(picked), endOfDay(anchor)];
      setEndDate(picked);
      props.onChangeRange(start, end);
      return;
    }

    // First tap of a new range: clear the previous end.
    setAnchor(picked);
    setEndDate(null);
  };

  const handleMonthSelect = (year: number, month: number) => {
    setMonthView(prev => setMonth(setYear(prev, year), month));
    setView('month');
  };

  const isDayDisabled = (date: Date): boolean =>
    date < startOfDay(minDate) || date > endOfDay(maxDate);

  const isEdge = (date: Date): boolean => {
    if (props.mode === 'single') {
      return !!selected && isSameDay(date, selected);
    }
    return (
      (!!anchor && isSameDay(date, anchor)) ||
      (!!endDate && isSameDay(date, endDate))
    );
  };

  const isInRange = (date: Date): boolean => {
    if (props.mode === 'single' || !anchor || !endDate) {
      return false;
    }
    const [a, b] = anchor <= endDate ? [anchor, endDate] : [endDate, anchor];
    return date >= startOfDay(a) && date <= endOfDay(b);
  };

  const monthMatrix = generateMonthMatrix(
    monthView.getFullYear(),
    monthView.getMonth(),
  );
  const hasPrev = startOfMonth(monthView) > startOfDay(minDate);
  const hasNext = endOfMonth(monthView) < endOfDay(maxDate);
  const titleLabel = `${monthNames[monthView.getMonth()]} ${monthView.getFullYear()}`;

  const minYear = getYear(minDate);
  const maxYear = getYear(maxDate);
  const years = Array.from(
    {length: maxYear - minYear + 1},
    (_, i) => minYear + i,
  );
  const initialScrollIndex = Math.max(0, monthView.getFullYear() - minYear);

  // FlashList v2 only knows the real year-block height after its first layout
  // (`onLoad`); `initialScrollIndex` alone is resolved against the default
  // estimate, so on Android the overview can open parked a few years off (and
  // not repaint until a scroll). Re-apply the scroll once measured so the
  // current year lands where it should.
  const yearListRef = useRef<FlashListRef<number>>(null);
  const handleYearListLoad = useCallback(() => {
    yearListRef.current?.scrollToIndex({
      index: initialScrollIndex,
      animated: false,
    });
  }, [initialScrollIndex]);

  const renderYearBlock = ({item: year}: {item: number}) => (
    <View style={themeStyles.dateSelectorYear}>
      <View style={themeStyles.dateSelectorYearLabel}>
        <Text style={themeStyles.sidebarLinkTextBold}>{year}</Text>
      </View>
      <View style={[themeStyles.flexRow, themeStyles.flexWrap]}>
        {monthShortNames.map((monthName, month) => {
          const monthStart = startOfMonth(new Date(year, month, 1));
          const monthEnd = endOfMonth(monthStart);
          const isDisabled =
            monthEnd < startOfDay(minDate) || monthStart > endOfDay(maxDate);
          const isSelectedMonth =
            year === monthView.getFullYear() && month === monthView.getMonth();
          return (
            <View key={monthName} style={themeStyles.dateSelectorMonthCell}>
              <PressableWithFeedback
                disabled={isDisabled}
                onPress={() => handleMonthSelect(year, month)}
                hoverDimmingValue={1}
                accessibilityLabel={`${monthName} ${year}`}
                style={[
                  themeStyles.dateSelectorMonth,
                  isSelectedMonth && themeStyles.dateSelectorMonthSelected,
                ]}>
                <Text
                  style={
                    isDisabled ? themeStyles.buttonOpacityDisabled : undefined
                  }
                  color={
                    // eslint-disable-next-line no-nested-ternary
                    isDisabled
                      ? theme.textSupporting
                      : isSelectedMonth
                        ? theme.textReversed
                        : theme.text
                  }>
                  {monthName}
                </Text>
              </PressableWithFeedback>
            </View>
          );
        })}
      </View>
    </View>
  );

  return (
    <View>
      <View style={themeStyles.dateSelectorHeader}>
        {view === 'month' ? (
          <PeriodNavButton
            direction={CONST.DIRECTION.LEFT}
            disabled={!hasPrev}
            onPress={() => setMonthView(subMonths(monthView, 1))}
          />
        ) : null}
        <PressableWithFeedback
          onPress={() => setView(view === 'month' ? 'overview' : 'month')}
          hoverDimmingValue={1}
          // PressableWithFeedback applies `style` to the inner pressable, not to the
          // OpacityView wrapper that is the actual flex child of the header row. The
          // grow-to-fill must live on `wrapperStyle` or the title collapses to content
          // width and the whole row packs to the left.
          wrapperStyle={themeStyles.flex1}
          style={[
            themeStyles.flexRow,
            themeStyles.justifyContentCenter,
            themeStyles.alignItemsCenter,
          ]}
          accessibilityLabel={titleLabel}>
          <View style={themeStyles.dateSelectorHeaderSpacer} />
          <Text style={themeStyles.sidebarLinkTextBold}>{titleLabel}</Text>
          <Icon
            src={KirokuIcons.DownArrow}
            fill={theme.icon}
            width={12}
            height={12}
            additionalStyles={[themeStyles.ml1]}
          />
        </PressableWithFeedback>
        {view === 'month' ? (
          <PeriodNavButton
            direction={CONST.DIRECTION.RIGHT}
            disabled={!hasNext}
            onPress={() => setMonthView(addMonths(monthView, 1))}
          />
        ) : null}
      </View>

      {view === 'overview' ? (
        <View style={themeStyles.dateSelectorOverview}>
          <FlashList
            ref={yearListRef}
            data={years}
            extraData={`${monthView.getFullYear()}-${monthView.getMonth()}`}
            keyExtractor={year => String(year)}
            renderItem={renderYearBlock}
            initialScrollIndex={initialScrollIndex}
            onLoad={handleYearListLoad}
            showsVerticalScrollIndicator={false}
          />
        </View>
      ) : (
        <View>
          <View style={themeStyles.flexRow}>
            {daysOfWeek.map(dayOfWeek => (
              <View
                key={dayOfWeek}
                style={[
                  themeStyles.calendarDayRoot,
                  themeStyles.flex1,
                  themeStyles.justifyContentCenter,
                  themeStyles.alignItemsCenter,
                ]}>
                <Text style={themeStyles.sidebarLinkTextBold}>{dayOfWeek}</Text>
              </View>
            ))}
          </View>

          <View style={themeStyles.dateSelectorWeeks}>
            {monthMatrix.map(week => {
              const firstRealDay = week.find(d => !!d) ?? 0;
              const weekKey = `${monthView.getFullYear()}-${monthView.getMonth()}-w${firstRealDay}`;
              return (
                <View key={weekKey} style={themeStyles.flexRow}>
                  {week.map((day, index) => {
                    if (!day) {
                      return (
                        <View
                          // eslint-disable-next-line react/no-array-index-key
                          key={`${weekKey}-empty-${index}`}
                          style={themeStyles.calendarDayRoot}
                        />
                      );
                    }
                    const cellDate = new Date(
                      monthView.getFullYear(),
                      monthView.getMonth(),
                      day,
                    );
                    const disabled = isDayDisabled(cellDate);
                    const edge = isEdge(cellDate);
                    const inRange = isInRange(cellDate);

                    let bgColor = 'transparent';
                    if (edge) {
                      bgColor = theme.appColor;
                    } else if (inRange) {
                      bgColor = theme.calendarRangeBG;
                    }
                    const textColor = edge ? theme.textReversed : theme.text;

                    return (
                      <PressableWithoutFeedback
                        key={`${monthView.getFullYear()}-${monthView.getMonth()}-${day}`}
                        disabled={disabled}
                        onPress={() => handleDayPress(day)}
                        style={themeStyles.calendarDayRoot}
                        accessibilityLabel={String(day)}>
                        {() => (
                          <View
                            style={[
                              themeStyles.calendarDayContainer,
                              StyleUtils.getBackgroundColorStyle(bgColor),
                            ]}>
                            <Text
                              style={
                                disabled
                                  ? themeStyles.buttonOpacityDisabled
                                  : undefined
                              }
                              color={
                                disabled ? theme.textSupporting : textColor
                              }>
                              {day}
                            </Text>
                          </View>
                        )}
                      </PressableWithoutFeedback>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

Calendar.displayName = 'Calendar';

export default Calendar;
