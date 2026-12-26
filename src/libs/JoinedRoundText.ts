import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {JoinedSession, SessionEntry} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {findDrinkNameTranslationKey} from './DataHandling';
import type {PouredDrink} from './JoinedSessionDrinks';
import {getJoinedMemberName, getRoundReach} from './JoinedSessionUtils';
import type {RoundPerson} from './JoinedSessionUtils';

/** What rounds in joined sessions are called on screen, wherever they show. */

type Translate = LocaleContextProps['translate'];

/** Who the drinks of a session name, by user id. */
type Profiles = Pick<JoinedSession, 'member_profiles'>;

/** The most people named in one line. With more of them, one is and the rest
 *  are counted. */
const MAX_NAMES = 2;

/**
 * Several people as the strings take them: the names that fit in a line, and
 * how many more there are. Somebody without a name is one of those.
 */
function getPeopleParams(people: RoundPerson[]): {
  names: string[];
  otherCount: number;
} {
  const known = people.flatMap(({name}) => (name ? [name] : []));
  const names = people.length > MAX_NAMES ? known.slice(0, 1) : known;
  return {names, otherCount: people.length - names.length};
}

/** "from Kuba", for a drink somebody else logged for the user. */
function getPouredByText(
  pouredBy: UserID,
  profiles: Profiles,
  translate: Translate,
): string {
  const displayName = getJoinedMemberName(profiles, pouredBy);
  return displayName
    ? translate('joinedSession.rounds.from', {displayName})
    : translate('joinedSession.rounds.fromSomeone');
}

/**
 * What a drink's row says of its round: who it came from, or, on the user's own
 * drink of a round of theirs, who else got one. Nothing for any other drink.
 *
 * @param profiles - `undefined` with joined sessions off
 */
function getRoundNote(
  entry: SessionEntry,
  profiles: Profiles | undefined,
  userID: UserID | undefined,
  translate: Translate,
): string | undefined {
  if (!profiles) {
    return undefined;
  }
  if (entry.poured_by) {
    return getPouredByText(entry.poured_by, profiles, translate);
  }
  const reach = getRoundReach(entry, profiles, userID);
  return reach.length > 0
    ? translate('joinedSession.rounds.roundFor', getPeopleParams(reach))
    : undefined;
}

/** "Kuba logged a beer for you", for the drinks that have just arrived. */
function getPouredDrinksText(
  drinks: PouredDrink[],
  profiles: Profiles | undefined,
  translate: Translate,
): string {
  const [first] = drinks;
  const count = drinks.reduce((sum, {entry}) => sum + entry.count, 0);
  if (drinks.some(({pouredBy}) => pouredBy !== first.pouredBy)) {
    return translate('joinedSession.rounds.othersLoggedDrinks', {count});
  }
  const displayName =
    getJoinedMemberName(profiles, first.pouredBy) ??
    translate('joinedSession.rounds.someone');
  // "Other" is no drink one can be said to have logged.
  return count === 1 && first.entry.key !== CONST.DRINKS.KEYS.OTHER
    ? translate('joinedSession.rounds.loggedDrink', {
        displayName,
        drink: translate(
          findDrinkNameTranslationKey(first.entry.key),
        ).toLowerCase(),
      })
    : translate('joinedSession.rounds.loggedDrinks', {displayName, count});
}

export {getPeopleParams, getPouredByText, getPouredDrinksText, getRoundNote};
