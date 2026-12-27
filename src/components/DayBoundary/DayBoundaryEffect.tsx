import React, {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionList} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import getDayBoundaryEffect, {getMovableSessions} from './getDayBoundaryEffect';

type DayBoundaryEffectProps = {
  /** The signed-in user */
  userID: UserID;

  /** Their own sessions */
  sessions: DrinkingSessionList | undefined;

  /** The hour in force */
  from: DayStartHour;

  /** The chosen hour */
  to: DayStartHour;
};

/** The line under the picker: what the chosen hour does to the user's sessions. */
function DayBoundaryEffect({
  userID,
  sessions,
  from,
  to,
}: DayBoundaryEffectProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const today = useToday();
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  // Said out loud, because the compiler puts this together with what depends on
  // the hour, and then a held button goes over the whole history on every step.
  const movableSessions = useMemo(
    () => getMovableSessions(sessions),
    [sessions],
  );
  const {change, detail} = getDayBoundaryEffect({
    sessions: movableSessions,
    isHistoryComplete: loadedFromByUser?.[userID] === 0,
    from,
    to,
    today,
    translate,
    locale: preferredLocale,
  });

  return (
    <Text
      style={[styles.introText, styles.dayBoundaryEffect]}
      testID="day-boundary-effect">
      <Text
        style={[styles.introText, styles.textStrong, styles.textPlainColor]}>
        {change}
      </Text>
      {detail ? ` ${detail}` : null}
    </Text>
  );
}

DayBoundaryEffect.displayName = 'DayBoundaryEffect';

export default DayBoundaryEffect;
