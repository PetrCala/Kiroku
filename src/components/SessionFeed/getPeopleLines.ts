import type {LocaleContextProps} from '@components/LocaleContextProvider';

/** People named on one line: some of them, and how many more there are. */
type PeopleLine = {
  /** The ones it names, in order */
  names: string[];

  /** How many it doesn't */
  othersCount: number;
};

/** Up to this many people are all named. */
const MAX_NAMED = 3;

/** With more of them this many are, and the rest counted. */
const MAX_NAMED_WITH_OTHERS = 2;

/**
 * The ways to name people on one line, the fullest first and each shorter than
 * the last: "You, Kuba and Jana", "You, Kuba and 1 other", "You and 2 others".
 * Which one a card shows depends on what fits.
 *
 * @param names - everybody's, in order. Empty for somebody whose name isn't
 *   known, who is only counted.
 */
function getPeopleLines(names: string[]): PeopleLine[] {
  const known = names.filter(name => name !== '');
  const isEverybodyNamed =
    known.length === names.length && names.length <= MAX_NAMED;
  const mostNamed = isEverybodyNamed
    ? known.length
    : Math.min(known.length, MAX_NAMED_WITH_OTHERS);
  return Array.from({length: mostNamed}, (_, index) => {
    const shown = known.slice(0, mostNamed - index);
    return {names: shown, othersCount: names.length - shown.length};
  });
}

/** One way to name people, in words: "You, Kuba and 3 others". */
function describePeople(
  {names, othersCount}: PeopleLine,
  translate: LocaleContextProps['translate'],
): string {
  return othersCount > 0
    ? `${names.join(', ')} ${translate('homeScreen.feed.joined.others', {
        count: othersCount,
      })}`
    : translate('homeScreen.feed.joined.people', {names});
}

export default getPeopleLines;
export {describePeople};
export type {PeopleLine};
