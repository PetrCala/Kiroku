import React, {useEffect, useState} from 'react';
import {AccessibilityInfo, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import SessionBar from '@components/DeletedSessionBar/SessionBar';
import Text from '@components/Text';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import getPlatform from '@libs/getPlatform';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import openOwnSession from '@libs/openOwnSession';
import {getSessionDisplayName} from '@libs/SessionName';
import {formatTime} from '@libs/ZonedTime';
import {clearRecapEndedNight} from '@userActions/MorningRecap';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, RecapEndedNight} from '@src/types/onyx';

/**
 * Whether the recap was saved just now. An older note is from an earlier run of
 * the app, and one from the future from before the clock was set back.
 */
function isFromJustNow({saved_at: savedAt}: RecapEndedNight): boolean {
  const age = Date.now() - savedAt;
  return age >= 0 && age <= CONST.MORNING_RECAP.ENDED_BAR_MAX_AGE;
}

type RecapEndedOfferProps = {
  note: RecapEndedNight;
  session: DrinkingSession;
};

/** The bar itself. Its time runs from when it comes up. */
function RecapEndedOffer({note, session}: RecapEndedOfferProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const dayStartHour = useOwnDayStartHour();
  const [isStaying, setIsStaying] = useState(false);
  const [hasScreenReader, setHasScreenReader] = useState(false);

  const name = getSessionDisplayName(session, dayStartHour, preferredLocale);
  const end = translate('morningRecap.justEnded', {
    time: formatTime(note.end_time, getSessionTimezone(session)),
    isAbout: note.isAbout,
  });
  const sentence = `${name} ${end}`;

  const hasLonger = isStaying || hasScreenReader;
  useEffect(() => {
    const timer = setTimeout(
      clearRecapEndedNight,
      hasLonger
        ? CONST.MORNING_RECAP.ENDED_BAR_TIME_EXTENDED
        : CONST.MORNING_RECAP.ENDED_BAR_TIME,
    );
    return () => clearTimeout(timer);
  }, [hasLonger]);

  // Not on the web, where react-native-web always says that one is on.
  useEffect(() => {
    if (getPlatform() === CONST.PLATFORM.WEB) {
      return undefined;
    }
    let isCurrent = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then(isEnabled => {
        if (!isCurrent) {
          return;
        }
        setHasScreenReader(isEnabled);
      })
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, []);

  // iOS has no live regions, so there it has to be said out loud.
  useEffect(() => {
    if (getPlatform() !== CONST.PLATFORM.IOS) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(sentence);
  }, [sentence]);

  return (
    <SessionBar
      action={translate('common.edit')}
      onAction={() => {
        clearRecapEndedNight();
        openOwnSession(note.sessionId, session, LiveSessionCache.get()?.id);
      }}
      onStay={() => setIsStaying(true)}
      onLeave={() => setIsStaying(false)}
      testID="recap-ended-bar"
      actionTestID="recap-ended-edit">
      <View
        accessible
        accessibilityLabel={sentence}
        style={[styles.flex1, styles.flexRow, styles.gap1]}>
        <Text style={styles.sessionToastText} numberOfLines={1}>
          {name}
        </Text>
        {/* A long name gives way to it. Where even this is too long, on the
            narrowest phone with the largest text, it's cut before the time. */}
        <Text
          style={[styles.sessionToastText, styles.flexShrink0, styles.mw100]}
          numberOfLines={1}
          ellipsizeMode="head">
          {end}
        </Text>
      </View>
    </SessionBar>
  );
}

RecapEndedOffer.displayName = 'RecapEndedOffer';

type RecapEndedNoteProps = {
  /** What the save left behind */
  note: RecapEndedNight;
};

/** There for as long as Home is in front, and says whether there is a bar. */
function RecapEndedNote({note}: RecapEndedNoteProps) {
  const sessions = useCurrentUserDrinkingSessions();
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const [isRecent] = useState(() => isFromJustNow(note));
  const session = sessions?.[note.sessionId];

  const isOver = !isRecent || (!!sessions && !session);
  useEffect(() => {
    if (!isOver) {
      return;
    }
    clearRecapEndedNight();
  }, [isOver]);

  // The other bar goes first, because its undo runs out.
  const isTaken = !!held && SessionDelete.isHeldByThisRun(held);
  if (isOver || !session || isTaken) {
    return null;
  }
  return <RecapEndedOffer note={note} session={session} />;
}

RecapEndedNote.displayName = 'RecapEndedNote';

export default RecapEndedNote;
