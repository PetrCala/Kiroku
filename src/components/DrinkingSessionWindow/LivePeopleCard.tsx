import React from 'react';
import {View} from 'react-native';
import {useUserData} from '@components/OnyxProvider';
import {PressableWithFeedback} from '@components/Pressable';
import openJoinedPage from '@components/SessionFeed/openJoinedPage';
import SessionNumberDrinks from '@components/SessionNumberBlock/SessionNumberDrinks';
import SessionNumberScale from '@components/SessionNumberBlock/SessionNumberScale';
import Text from '@components/Text';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useJoinedRows from '@hooks/useJoinedRows';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getSessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';
import type {DrinkingSession, JoinedSessionId} from '@src/types/onyx';
import {
  describeLivePerson,
  getLiveLineCount,
  getLivePeople,
  getShortNames,
  splitLivePeople,
} from './livePeople';
import LivePeopleFaces from './LivePeopleFaces';
import LivePersonRow from './LivePersonRow';

type LivePeopleCardProps = {
  /** The user's own live session */
  session: DrinkingSession;

  /** The link it's in, with somebody else there */
  joinedID: JoinedSessionId;

  /** The user's units so far */
  totalUnits: number;
};

/**
 * The live screen's totals with other people in it: the user's own number leads
 * the card, and under it each of the others has a line as on a joint card in the
 * feed, ending in their strip (docs/joined-sessions.md, 8).
 *
 * It reads the others' numbers itself, so a drink of theirs draws this again and
 * nothing else. How high it is follows from the screen and from how many people
 * there are, never from what they had, so the wheel and Add stay where they are.
 *
 * The others are one button, which opens the page with everybody. The user's own
 * number isn't part of it, and is read out as it is without them.
 */
function LivePeopleCard({session, joinedID, totalUnits}: LivePeopleCardProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const {top, bottom} = useSafeAreaInsets();
  const userDataList = useUserData();
  const preferences = useCurrentUserPreferences();
  const palette = useResolvedPalette(preferences);
  const {rows: joinedRows, asOf, statedAsOf} = useJoinedRows(joinedID);

  const people = getLivePeople(joinedRows, userDataList, preferences);
  const {rows, rest} = splitLivePeople(
    people,
    getLiveLineCount(windowHeight - top - bottom),
  );
  const names = getShortNames(people.map(({row}) => row.name));
  const isOld = asOf !== undefined;
  const own = getSessionNumbers(session, {
    preferences,
    palette,
    now: session.start_time,
  });

  return (
    <View style={styles.livePeopleCard}>
      <View style={styles.livePeopleHead}>
        <Text testID="session-total-units" style={styles.sessionSummaryUnits}>
          {totalUnits}
        </Text>
        <Text style={styles.mutedTextLabel}>
          {translate('sessionNumbers.units', {unitCount: totalUnits})}
        </Text>
        <SessionNumberDrinks drinkCounts={own.drinkCounts} />
      </View>
      <SessionNumberScale numbers={own} />
      <PressableWithFeedback
        accessibilityLabel={[
          translate('joinedSession.people.showEverybody'),
          ...people.map(person =>
            describeLivePerson(person, statedAsOf, translate),
          ),
        ].join('; ')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => openJoinedPage(joinedID)}
        testID="joined-live">
        {rows.map((person, index) => (
          <LivePersonRow
            key={person.row.userID}
            person={person}
            name={names[index]}
            isOld={isOld}
            statedAsOf={statedAsOf}
            isAtBottom={rest.length === 0 && index === rows.length - 1}
          />
        ))}
        {rest.length > 0 && (
          <LivePeopleFaces
            people={rest}
            isOld={isOld}
            statedAsOf={statedAsOf}
            isAlone={rows.length === 0}
          />
        )}
      </PressableWithFeedback>
    </View>
  );
}

LivePeopleCard.displayName = 'LivePeopleCard';

export default LivePeopleCard;
