import React, {useState} from 'react';
import {View} from 'react-native';
import ScrollView from '@components/ScrollView';
import {getDayTones} from '@components/Statistics/period/chart/tones';
import PeriodBar from '@components/Statistics/period/PeriodBar';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLocalize from '@hooks/useLocalize';
import useLedger from '@hooks/useStatistics/useLedger';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {resolvePalette} from '@libs/SessionColorPalettes';
import {getPeriod, summarizeWindow} from '@libs/Statistics/ledger';
import type {
  DayNumber,
  Ledger,
  Period,
  PeriodOptions,
  ReferenceKind,
  WindowOptions,
} from '@libs/Statistics/ledger';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import {
  getChartKey,
  getComparison,
  getReferences,
  pickReference,
} from './figures';
import type {SessionFilter} from './figures';
import HeldCards from './HeldCards';
import KindTabs from './KindTabs';
import {getAnchorOf, getPeriodAt} from './navigation';
import NeverLogged from './NeverLogged';
import PeriodCards from './PeriodCards';
import PeriodStatisticsSkeleton from './PeriodStatisticsSkeleton';
import StatisticsSheets from './sheets/StatisticsSheets';
import type {OpenSheet} from './sheets/StatisticsSheets';
import usePeriodKind from './usePeriodKind';
import createStatisticsWords from './words';

/** The time control stays while the cards scroll under it. */
const STICKY_INDICES = [1];

/**
 * The part of the history that is on the device, as a history of its own: the
 * days before it are unknown and not alcohol-free.
 */
function getLoadedPart(ledger: Ledger, from: DayNumber | undefined): Ledger {
  if (from === undefined) {
    return ledger;
  }
  return {
    ...ledger,
    days: ledger.days.filter(({day}) => day >= from),
    firstDay: Math.max(ledger.firstDay ?? from, from),
  };
}

function PeriodStatistics() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const preferences = useCurrentUserPreferences();
  const {
    ledger,
    limits,
    weekStart,
    today,
    status,
    isOffline,
    isHistoryComplete,
    isHistoryStalled,
    loadedFromDay,
    isWindowLoaded,
  } = useLedger();
  const {kind, selectKind, isLoading: isKindLoading} = usePeriodKind();
  const [anchor, setAnchor] = useState<DayNumber>();
  const [chosenReference, setChosenReference] =
    useState<ReferenceKind>('previous');
  // The sheet keeps its content while it slides away.
  const [sheet, setSheet] = useState<OpenSheet>();
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  const {firstDay} = ledger;
  // All of a history that can't be read further back begins where it's cut: the
  // years before that are unknown, and would stand there as empty bars.
  const isWholeCut =
    kind === 'all' && isHistoryStalled && loadedFromDay !== undefined;
  const periodOptions: PeriodOptions = {
    today,
    weekStart,
    firstDay:
      firstDay !== undefined && isWholeCut
        ? Math.max(firstDay, loadedFromDay)
        : firstDay,
  };
  const options: WindowOptions = {limits, weekStart, today};
  const words = createStatisticsWords({translate, preferredLocale, today});
  const tones = getDayTones(
    resolvePalette(preferences?.session_color_palette),
    theme,
  );

  const openSheet = (next: OpenSheet) => {
    setSheet(next);
    setIsSheetOpen(true);
  };
  const closeSheet = () => setIsSheetOpen(false);

  // Why nothing more is coming, which is also what to do about it.
  const stalledText = isOffline ? 'offline' : 'failed';

  if (status === 'unavailable') {
    return (
      <StatCard testID="statistics-unavailable">
        <Text style={styles.statsText}>
          {translate(`periodStatistics.history.${stalledText}.unavailable`)}
        </Text>
      </StatCard>
    );
  }
  // Without a first day there's nothing here, but there may be something older.
  const isFirstDayPending =
    firstDay === undefined && !isHistoryComplete && !isHistoryStalled;
  if (status === 'loading' || isKindLoading || isFirstDayPending) {
    return <PeriodStatisticsSkeleton kind={kind} onSelectKind={selectKind} />;
  }
  if (firstDay === undefined) {
    return <NeverLogged />;
  }

  const period = getPeriodAt(kind, anchor, periodOptions);
  const {reference, other} = pickReference(
    getReferences(period, periodOptions),
    chosenReference,
  );
  const goTo = (next: Period) => {
    setAnchor(getAnchorOf(next));
  };
  const goBy = (step: 1 | -1) =>
    goTo(getPeriod(kind, period.offset + step, periodOptions));
  const versus = (name: string) =>
    translate('periodStatistics.comparison.versus', {name});

  const isPeriodLoaded = isWindowLoaded(period.elapsed);
  // Nothing more is coming for now: offline, or the older sessions couldn't be
  // read. What's here is then shown for what it is.
  const isCut = isHistoryStalled && (isWholeCut || !isPeriodLoaded);
  const loadedPart = isHistoryStalled
    ? getLoadedPart(ledger, loadedFromDay)
    : ledger;
  const shownLedger = isCut ? loadedPart : ledger;
  const isMissing =
    isCut &&
    (loadedFromDay === undefined || loadedFromDay > period.elapsed.end);
  const summary = summarizeWindow(shownLedger, period.window, options);
  const isReferenceLoaded = !!reference && isWindowLoaded(reference.window);
  const compared =
    reference && isReferenceLoaded && !isCut
      ? getComparison(ledger, summary, reference, options)
      : undefined;
  const isComparisonPending =
    !!reference && !isReferenceLoaded && !isHistoryStalled;
  const periodName = words.periodName(period);
  const chartKey = getChartKey(period, reference);
  const comparison =
    reference && (compared || isComparisonPending)
      ? versus(words.windowName(kind, reference.window))
      : undefined;
  const canSwitch = !!comparison && !!other;

  // With the period of the card that was pressed. That can still be the one
  // before: the lower cards follow a moment after the period (`PeriodCards`).
  const source = {period, chartKey, isCut};
  const onOpenSessions = (title: string, filter: SessionFilter) =>
    openSheet({type: 'sessions', title, filter, source});
  const onOpenDrink = (drinkKey: DrinkKey) =>
    openSheet({type: 'drink', drinkKey, source});

  const renderCards = () => {
    if (!isPeriodLoaded && !isHistoryStalled) {
      return (
        <HeldCards label={translate('periodStatistics.history.loading')} />
      );
    }
    return (
      <>
        {!!isCut && (
          <Text
            style={[styles.statsNote, styles.ph4, styles.mb2]}
            testID="statistics-history-note">
            {isMissing || loadedFromDay === undefined
              ? translate(`periodStatistics.history.${stalledText}.missing`)
              : translate(`periodStatistics.history.${stalledText}.since`, {
                  date: words.longDay(loadedFromDay),
                })}
          </Text>
        )}
        {!isMissing && (
          <PeriodCards
            ledger={shownLedger}
            wholeHistory={isHistoryComplete ? ledger : undefined}
            period={period}
            summary={summary}
            options={options}
            compared={compared}
            isComparisonPending={isComparisonPending}
            tones={tones}
            words={words}
            chartKey={chartKey}
            onOpenSessions={onOpenSessions}
            onOpenDrink={onOpenDrink}
          />
        )}
      </>
    );
  };

  return (
    <>
      <ScrollView
        stickyHeaderIndices={STICKY_INDICES}
        contentContainerStyle={styles.pb5}
        testID="statistics-scroll">
        <KindTabs selected={kind} onSelect={selectKind} />
        <PeriodBar
          name={periodName}
          onOpenList={
            kind === 'all' ? undefined : () => openSheet({type: 'periods'})
          }
          listAccessibilityLabel={translate('periodStatistics.showAllPeriods', {
            // One button with the comparison, unless that is one itself.
            name:
              comparison && !canSwitch
                ? `${periodName}, ${comparison}`
                : periodName,
          })}
          comparison={comparison}
          onSwitchComparison={
            other ? () => setChosenReference(other.kind) : undefined
          }
          switchAccessibilityLabel={
            other
              ? translate('periodStatistics.comparison.switchTo', {
                  name: words.windowName(kind, other.window),
                })
              : undefined
          }
          onPrevious={() => goBy(-1)}
          onNext={() => goBy(1)}
          canGoPrevious={period.hasPrevious}
          canGoNext={period.hasNext}
          hasArrows={kind !== 'all'}
        />
        <View style={canSwitch ? styles.statsCardsUnderSwitch : null}>
          {renderCards()}
        </View>
      </ScrollView>
      {!!sheet && (
        <StatisticsSheets
          sheet={sheet}
          isVisible={isSheetOpen}
          onClose={closeSheet}
          ledger={ledger}
          loadedPart={loadedPart}
          period={period}
          options={options}
          words={words}
          isWindowLoaded={isWindowLoaded}
          onSelectPeriod={next => {
            goTo(next);
            closeSheet();
          }}
        />
      )}
    </>
  );
}

PeriodStatistics.displayName = 'PeriodStatistics';

export default PeriodStatistics;
