import type {LocaleContextProps} from '@components/LocaleContextProvider';
import DateUtils from '@libs/DateUtils';
import {getBarPart} from '@libs/GroupStatistics';
import type {
  CardFigure,
  GroupStatisticsRow,
  RowPerson,
  StatisticsCard,
} from '@libs/GroupStatistics';
import type {
  Change,
  DayNumber,
  Period,
  Reference,
} from '@libs/Statistics/ledger';
import {formatDay, getMonthAndYear} from '@screens/Statistics/period/dates';
import {roundFigure} from '@screens/Statistics/period/rounding';
import type {StatisticsWords} from '@screens/Statistics/period/words';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type WordsOptions = {
  translate: LocaleContextProps['translate'];
  preferredLocale: LocaleContextProps['preferredLocale'];

  /** The ones of Statistics, for the numbers, the dates and the periods */
  words: StatisticsWords;

  /** The last day that counts. A year is only written out when it isn't this day's */
  today: DayNumber;

  /** The period on screen, as `finishPeriod` leaves it */
  period: Period;
  reference: Reference | undefined;
};

/** What the two bars stand for. */
type LegendText = {now: string; before: string | undefined};

/** A row's figures as they're written, and how long their bars are, 0 to 1. */
type FigureText = {
  now: string;
  before: string | undefined;
  nowPart: number;
  beforePart: number | undefined;
};

/** Everything a row says, so that drawing it takes no thinking. */
type RowText = {
  userID: UserID;
  name: string;
  photoUrl: string | undefined;
  isMe: boolean;

  /** "since 12 Dec", for somebody who began inside the period */
  since: string | undefined;

  /** There's either a figure or a text, and neither while the days aren't here */
  figure: FigureText | undefined;
  text: string | undefined;

  /** The whole row in sentences, for a screen reader */
  spoken: string;

  /** What a tap opens: the two side by side, or the month where they are */
  opens: 'pair' | 'month' | undefined;
};

type CardText = {
  figure: CardFigure;

  /** The user's own change, the only one that's put in words */
  change: string | undefined;

  /** Left out when no row has a bar */
  legend: LegendText | undefined;
  rows: readonly RowText[];
};

/** Of what somebody drinks, only the two they have most of. */
const SHOWN_KINDS = 2;

/** A smaller part would be written as 0%. */
const SMALLEST_SHARE = 0.005;

/**
 * Every text of a group's statistics, for one period in one language
 * (docs/group-statistics.md, 4). It's made once and not for each row: the
 * formats behind it cost more than all the rows of a card.
 */
function createGroupStatisticsWords({
  translate,
  preferredLocale,
  words,
  today,
  period,
  reference,
}: WordsOptions) {
  const {kind, window, elapsed} = period;
  const dateLocale = DateUtils.getDateFnsLocale(preferredLocale);
  const until = (day: DayNumber) =>
    translate('groups.statistics.until', {date: words.longDay(day)});

  // A period that's over goes by its name, and one that isn't by the last day
  // that counts. The same for the earlier one, of which only as many days count.
  const isOver = elapsed.end === window.end;
  const isWholeBefore = reference?.comparable.end === reference?.window.end;
  const legendNow = isOver
    ? words.windowName(kind, window)
    : until(elapsed.end);
  const whenNow = isOver ? words.whenPeriod(period) : until(elapsed.end);
  const legendBefore =
    reference &&
    (isWholeBefore
      ? words.windowName(kind, reference.window)
      : until(reference.comparable.end));
  const whenBefore =
    reference &&
    (isWholeBefore
      ? words.whenReference(kind, reference)
      : until(reference.comparable.end));

  /** "12 Dec", with the year when it isn't this one. */
  const shortDate = (day: DayNumber) => {
    const {year} = getMonthAndYear(day);
    const date = formatDay(
      day,
      translate('periodStatistics.dateFormats.dayInRange'),
      dateLocale,
    );
    return year === getMonthAndYear(today).year ? date : `${date} ${year}`;
  };

  const getName = ({profile, isMe}: RowPerson) =>
    isMe
      ? translate('groups.you')
      : // An empty name is no name either.
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
        profile?.display_name?.trim() || translate('groups.someone');

  /** The figure with its noun: "61 units". */
  const speakFigure = (
    figure: CardFigure,
    value: number,
    outOf: number | undefined,
  ) => {
    switch (figure) {
      case 'units':
        return words.units(value);
      case 'sessions':
        return words.sessions(value);
      case 'unitsPerDay':
        return translate('groups.statistics.unitsPerDay', {
          text: words.units(value),
        });
      case 'freeDays':
      case 'drinks':
      default:
        return translate('groups.month.count', {
          freeDays: value,
          days: outOf ?? 0,
        });
    }
  };

  /** What a row says after the name, and all of it as it's read out. */
  const describeContent = (
    row: GroupStatisticsRow,
    {figure, scale}: StatisticsCard,
    name: string,
  ): Pick<RowText, 'figure' | 'text' | 'spoken'> => {
    const say = (text: string) => ({
      figure: undefined,
      text,
      spoken: translate('groups.statistics.rowA11y.text', {name, text}),
    });
    // What somebody drinks is as much about the period as a number is.
    const sayForPeriod = (text: string, spokenText = text, speaker = name) => ({
      figure: undefined,
      text,
      spoken: translate('groups.statistics.rowA11y.figure', {
        name: speaker,
        figure: spokenText,
        when: whenNow,
      }),
    });
    const speaker = (since: DayNumber | undefined) =>
      since === undefined
        ? name
        : translate('groups.statistics.rowA11y.since', {
            name,
            date: words.longDay(since),
          });

    switch (row.state) {
      case 'monthOnly':
        return say(translate('groups.statistics.monthOnly'));
      case 'daysOnly':
        return say(translate('groups.statistics.daysOnly'));
      case 'nothingLogged':
        return say(translate('groups.statistics.nothingLogged'));
      case 'noDrinks':
        return sayForPeriod(translate('groups.statistics.noDrinks'));
      case 'kinds': {
        const kinds = row.kinds
          .slice(0, SHOWN_KINDS)
          .filter(({share}) => share >= SMALLEST_SHARE)
          .map(({kind: drink, share}) =>
            translate(`groups.statistics.kinds.${drink}`, {
              share: words.percent(share),
            }),
          );
        return sayForPeriod(
          // On a narrow screen it breaks between the two and not inside of one.
          kinds.map(one => one.replace(/ /g, '\u00a0')).join(' · '),
          kinds.join(', '),
          speaker(row.since),
        );
      }
      case 'figure': {
        const {value, outOf, before} = row;
        const now = words.figure(value);
        const spokenNow = translate('groups.statistics.rowA11y.figure', {
          name: speaker(row.since),
          figure: speakFigure(figure, value, outOf),
          when: whenNow,
        });
        const spokenBefore =
          before && whenBefore
            ? translate('groups.statistics.rowA11y.before', {
                figure: words.figure(before.value),
                when: whenBefore,
              })
            : undefined;
        return {
          text: undefined,
          figure: {
            now:
              outOf === undefined
                ? now
                : translate('groups.statistics.outOf', {
                    text: now,
                    total: outOf,
                  }),
            before:
              before &&
              translate('groups.statistics.before', {
                text: words.figure(before.value),
              }),
            nowPart: getBarPart(value, scale),
            beforePart: before && getBarPart(before.value, scale),
          },
          spoken: [spokenNow, spokenBefore].filter(Boolean).join(' '),
        };
      }
      // Never on screen: a card is only drawn once its days are here.
      case 'notLoaded':
      default:
        return {figure: undefined, text: undefined, spoken: name};
    }
  };

  const describeRow = (
    row: GroupStatisticsRow,
    card: StatisticsCard,
  ): RowText => {
    const name = getName(row);
    const since = 'since' in row ? row.since : undefined;
    const opens = row.state === 'monthOnly' ? 'month' : 'pair';
    return {
      userID: row.userID,
      name,
      photoUrl: row.profile?.photo_url,
      isMe: row.isMe,
      since:
        since === undefined
          ? undefined
          : translate('groups.statistics.since', {date: shortDate(since)}),
      ...describeContent(row, card, name),
      opens: row.isMe ? undefined : opens,
    };
  };

  /** "8 fewer than at this point in November." */
  const describeChange = (
    rows: readonly GroupStatisticsRow[],
    change: Change | undefined,
  ): string | undefined => {
    const mine = rows.find(({isMe}) => isMe);
    if (!change || !reference || mine?.state !== 'figure' || !mine.before) {
      return undefined;
    }
    const when = words.whenReference(kind, reference);
    // From the figures as they're shown, so that the reader can check the sum.
    const difference = roundFigure(mine.value) - roundFigure(mine.before.value);
    if (roundFigure(difference) === 0) {
      return translate('groups.statistics.change.none', {when});
    }
    if (change.trend === 'same') {
      return translate('groups.statistics.change.same', {when});
    }
    return translate(
      difference > 0
        ? 'groups.statistics.change.more'
        : 'groups.statistics.change.fewer',
      {amount: words.figure(Math.abs(difference)), when},
    );
  };

  const describeCard = (card: StatisticsCard): CardText => {
    const rows = card.rows.map(row => describeRow(row, card));
    const hasBars = rows.some(({figure}) => !!figure);
    const hasBefore = rows.some(({figure}) => !!figure?.before);
    return {
      figure: card.figure,
      change: describeChange(card.rows, card.change),
      legend: hasBars
        ? {now: legendNow, before: hasBefore ? legendBefore : undefined}
        : undefined,
      rows,
    };
  };

  return {describeCard};
}

export default createGroupStatisticsWords;
export type {CardText, FigureText, LegendText, RowText};
