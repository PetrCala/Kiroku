import React from 'react';
import useLocalize from '@hooks/useLocalize';
import type {
  DayWindow,
  Ledger,
  Period,
  WindowOptions,
} from '@libs/Statistics/ledger';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import {getSessions, getUnitsOfHour} from '../figures';
import type {SessionFilter} from '../figures';
import type {StatisticsWords} from '../words';
import DrinkDetails from './DrinkDetails';
import PeriodList from './PeriodList';
import SessionList from './SessionList';
import StatisticsSheet from './StatisticsSheet';

/** What the card that was pressed was made from. */
type SheetSource = {
  period: Period;

  /** What the selected bar of a drink is let go with (`getChartKey`). */
  chartKey: string;

  /** Whether it showed only the part of the history that is on the device. */
  isCut: boolean;
};

type OpenSheet =
  | {type: 'periods'}
  | {
      type: 'sessions';
      title: string;
      filter: SessionFilter;
      source: SheetSource;
    }
  | {type: 'drink'; drinkKey: DrinkKey; source: SheetSource};

type StatisticsSheetsProps = {
  /** Which one, also while it slides away. */
  sheet: OpenSheet;
  isVisible: boolean;
  onClose: () => void;

  ledger: Ledger;

  /** The part of it that is on the device, for a card that is cut. */
  loadedPart: Ledger;

  /** The one on screen, for the list of periods. */
  period: Period;
  options: WindowOptions;
  words: StatisticsWords;
  isWindowLoaded: (window: DayWindow) => boolean;
  onSelectPeriod: (period: Period) => void;
};

/** Whatever a press on the screen opened: a list of periods, sessions or a drink. */
function StatisticsSheets({
  sheet,
  isVisible,
  onClose,
  ledger,
  loadedPart,
  period,
  options,
  words,
  isWindowLoaded,
  onSelectPeriod,
}: StatisticsSheetsProps) {
  const {translate} = useLocalize();

  if (sheet.type === 'periods') {
    return (
      <StatisticsSheet
        isVisible={isVisible}
        title={
          period.kind === 'all'
            ? words.periodName(period)
            : translate(`periodStatistics.periodList.${period.kind}`)
        }
        onClose={onClose}
        testID="statistics-periods-sheet">
        <PeriodList
          ledger={ledger}
          period={period}
          options={options}
          words={words}
          isLoaded={item => isWindowLoaded(item.elapsed)}
          onSelect={onSelectPeriod}
        />
      </StatisticsSheet>
    );
  }

  const {source} = sheet;
  const shownLedger = source.isCut ? loadedPart : ledger;

  if (sheet.type === 'drink') {
    const {drinkKey} = sheet;
    return (
      <StatisticsSheet
        isVisible={isVisible}
        title={words.drinkName(drinkKey)}
        onClose={onClose}
        testID="statistics-drink-sheet">
        <DrinkDetails
          drinkKey={drinkKey}
          ledger={shownLedger}
          period={source.period}
          options={options}
          words={words}
          chartKey={source.chartKey}
        />
      </StatisticsSheet>
    );
  }

  const {title, filter} = sheet;
  const records = getSessions(shownLedger, filter);
  const sessionsText = words.sessions(records.length);
  // An hour is only a part of its sessions. Its units come from where its bar
  // has them.
  const subtitle =
    filter.hour === undefined
      ? `${sessionsText}, ${words.units(records.reduce((sum, {units}) => sum + units, 0))}`
      : translate('periodStatistics.hours.inThisHour', {
          units: words.units(getUnitsOfHour(shownLedger, filter)),
          sessions: sessionsText,
        });
  return (
    <StatisticsSheet
      isVisible={isVisible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      testID="statistics-sessions-sheet">
      <SessionList
        records={records}
        words={words}
        hasDayHeadings={filter.window.start !== filter.window.end}
      />
    </StatisticsSheet>
  );
}

StatisticsSheets.displayName = 'StatisticsSheets';

export default StatisticsSheets;
export type {OpenSheet};
