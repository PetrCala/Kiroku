import {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {
  finishPeriod,
  getComparedPeople,
  getFiguresToChoose,
  getGroupReference,
  getGroupSharing,
  getPeriodOptions,
  getStatisticsRange,
} from '@libs/GroupStatistics';
import type {ComparedPerson, StatisticsContext} from '@libs/GroupStatistics';
import {getPeriod} from '@libs/Statistics/ledger';
import type {
  DayNumber,
  Period,
  Reference,
  ReferenceKind,
} from '@libs/Statistics/ledger';
import {pickReference} from '@screens/Statistics/period/figures';
import {getAnchorOf, getPeriodAt} from '@screens/Statistics/period/navigation';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Group,
  GroupID,
  GroupStatisticsFigure,
  GroupStatisticsView,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useCurrentUserDataVisibility from './useCurrentUserDataVisibility';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useGroupStatistics from './useGroupStatistics';
import type {GroupStatisticsState} from './useGroupStatistics';
import useLocalize from './useLocalize';
import {resolveWeekStart} from './useStatistics/useDrinkEvents';

type GroupComparison = Omit<GroupStatisticsState, 'statistics'> & {
  /** Everybody to compare, the user first. `undefined` until there's an answer */
  people: ComparedPerson[] | undefined;

  /** Where the last visit left off, or a month of alcohol-free days */
  kind: NonNullable<GroupStatisticsView['kind']>;
  figure: GroupStatisticsFigure;

  /** Whether that's known: until then, nothing says which period to show */
  isViewLoaded: boolean;

  /** What there is to choose from. One figure is no choice */
  figures: readonly GroupStatisticsFigure[];

  period: Period;
  reference: Reference | undefined;

  /** The comparison to switch to, if there's another one */
  otherReference: Reference | undefined;

  /** What the cards are made with */
  context: StatisticsContext;

  /** One period back or forward */
  goBy: (step: 1 | -1) => void;
  switchReference: () => void;
};

/**
 * What a group's statistics are about, and with what: the period on screen, what
 * it's compared with, the figures there are and the people
 * (docs/group-statistics.md, 4.2). The kind of period and the figure are kept on
 * the device, the period itself and the comparison only for this visit.
 */
function useGroupComparison(
  groupID: GroupID,
  group: Group,
  userID: UserID | undefined,
): GroupComparison {
  const {preferredLocale} = useLocalize();
  const {friends} = useCurrentUserData();
  const hiddenFrom = useCurrentUserDataVisibility()?.hidden_from;
  const preferences = useCurrentUserPreferences();
  const weekStart = resolveWeekStart(preferences?.first_day_of_week);
  const [view, viewMeta] = useOnyx(ONYXKEYS.GROUP_STATISTICS_VIEW);
  const [anchor, setAnchor] = useState<DayNumber>();
  const [chosenReference, setChosenReference] =
    useState<ReferenceKind>('previous');

  const isViewLoaded = viewMeta.status === 'loaded';
  const kind = view?.kind ?? 'month';
  const figures = getFiguresToChoose(getGroupSharing(group));
  // One that's remembered from a group where the user shows more isn't here.
  const figure = figures.find(one => one === view?.figure) ?? figures[0];

  // Nothing is read before it's known which period to read for.
  const readFor = isViewLoaded ? groupID : undefined;
  const {statistics, today, ...state} = useGroupStatistics(readFor, day => {
    const options = getPeriodOptions({
      today: day,
      weekStart,
      people: undefined,
    });
    return getStatisticsRange(
      getPeriodAt(kind, anchor, options),
      chosenReference,
      options,
    );
  });

  const people = getComparedPeople({
    statistics,
    group,
    userID,
    friends,
    hiddenFrom,
    locale: preferredLocale,
  });
  const options = getPeriodOptions({today, weekStart, people});
  const period = finishPeriod(getPeriodAt(kind, anchor, options));
  const {reference, other: otherReference} = pickReference(
    {
      previous: getGroupReference(period, 'previous', options),
      // A year has only the one before it.
      yearBefore:
        kind === 'year'
          ? undefined
          : getGroupReference(period, 'yearBefore', options),
    },
    chosenReference,
  );

  return {
    ...state,
    today,
    people,
    kind,
    figure,
    isViewLoaded,
    figures,
    period,
    reference,
    otherReference,
    context: {
      period,
      reference,
      options,
      drinksToUnits: preferences?.drinks_to_units,
    },
    goBy: step =>
      setAnchor(getAnchorOf(getPeriod(kind, period.offset + step, options))),
    switchReference: () => {
      if (otherReference) {
        setChosenReference(otherReference.kind);
      }
    },
  };
}

export default useGroupComparison;
export type {GroupComparison};
