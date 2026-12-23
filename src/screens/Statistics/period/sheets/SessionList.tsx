import React from 'react';
import type {ReactElement} from 'react';
import {FlatList, View} from 'react-native';
import DrinkingSessionOverview from '@components/DrinkingSessionOverview';
import Text from '@components/Text';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useStyledSafeAreaInsets from '@hooks/useStyledSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import type {
  DayNumber,
  LedgerSession,
  SessionRecord,
} from '@libs/Statistics/ledger';
import type {DrinkingSession} from '@src/types/onyx';
import type {StatisticsWords} from '../words';

type DaySessions = {
  day: DayNumber;
  sessions: Array<{sessionId: string; session: DrinkingSession}>;
};

/** The person's own copy of a session, the only kind this screen reads. */
function isOwnSession(session: LedgerSession): session is DrinkingSession {
  return !('members' in session);
}

function groupByDay(records: readonly SessionRecord[]): DaySessions[] {
  const groups: DaySessions[] = [];
  records.forEach(({day, sessionId, source: {session}}) => {
    if (!isOwnSession(session)) {
      return;
    }
    const last = groups.at(-1);
    if (last?.day === day) {
      last.sessions.push({sessionId, session});
    } else {
      groups.push({day, sessions: [{sessionId, session}]});
    }
  });
  return groups;
}

type SessionListProps = {
  /** Newest first. */
  records: readonly SessionRecord[];
  words: StatisticsWords;

  /** Scrolls away above the sessions. */
  header?: ReactElement;

  /** Left out where the sheet's title already is the day. */
  hasDayHeadings?: boolean;
};

/**
 * Sessions by day. The rows only show: editing or deleting one from here would
 * go back through a route that is made for the calendar, and that has frozen
 * this screen before.
 */
function SessionList({
  records,
  words,
  header,
  hasDayHeadings = true,
}: SessionListProps) {
  const styles = useThemeStyles();
  const drinkProfile = useDrinkProfile();
  const {paddingBottom} = useStyledSafeAreaInsets();

  return (
    <FlatList
      data={groupByDay(records)}
      keyExtractor={({day}) => String(day)}
      ListHeaderComponent={header}
      contentContainerStyle={styles.statsSheetList(paddingBottom)}
      renderItem={({item: {day, sessions}}) => (
        // The rows keep 4 at their sides, which lines them up with the heading.
        <View style={styles.ph3}>
          {!!hasDayHeadings && (
            <Text
              style={[
                styles.statsNote,
                styles.textStrong,
                styles.ph1,
                styles.pt2,
              ]}>
              {words.shortDay(day)}
            </Text>
          )}
          {sessions.map(({sessionId, session}) => (
            <DrinkingSessionOverview
              key={sessionId}
              sessionId={sessionId}
              session={session}
              readOnly
              drinkProfile={drinkProfile}
            />
          ))}
        </View>
      )}
    />
  );
}

SessionList.displayName = 'SessionList';

export default SessionList;
export {groupByDay};
