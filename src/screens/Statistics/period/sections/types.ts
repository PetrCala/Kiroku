import type {ChartTone} from '@components/Statistics/period/chart/tones';
import type {
  Ledger,
  Period,
  WindowOptions,
  WindowSummary,
} from '@libs/Statistics/ledger';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {ComparisonFigures, SessionFilter} from '../figures';
import type {StatisticsWords} from '../words';

/** Opens the sheet with the sessions behind a bar or a figure. */
type OpenSessions = (title: string, filter: SessionFilter) => void;

/** What every card of the screen is made from. */
type SectionProps = {
  ledger: Ledger;
  period: Period;
  summary: WindowSummary;
  options: WindowOptions;
  words: StatisticsWords;

  /** What a selected bar is let go with (`getChartKey`). */
  chartKey: string;
};

type ComparedSectionProps = SectionProps & {
  /** Left out when there is nothing to compare with. */
  compared: ComparisonFigures | undefined;
};

/** The person's colours, for the cards that draw kinds of days. */
type DayTones = readonly ChartTone[];

type PeriodCardsProps = ComparedSectionProps & {
  /** Everything there is, or nothing while older sessions are missing. */
  wholeHistory: Ledger | undefined;
  isComparisonPending: boolean;
  tones: DayTones;
  onOpenSessions: OpenSessions;
  onOpenDrink: (drinkKey: DrinkKey) => void;
};

export type {
  ComparedSectionProps,
  DayTones,
  OpenSessions,
  PeriodCardsProps,
  SectionProps,
};
