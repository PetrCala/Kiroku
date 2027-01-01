import React, {useEffect, useRef} from 'react';
import {AccessibilityInfo, View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useIsOnScreen from '@hooks/useIsOnScreen';
import useLocalize from '@hooks/useLocalize';
import usePouredDrinkNote from '@hooks/usePouredDrinkNote';
import type {RoundProfiles} from '@hooks/useRoundProfiles';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import {getPouredDrinksText} from '@libs/JoinedRoundText';
import type {PouredDrink} from '@libs/JoinedSessionDrinks';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

type PouredDrinkNoteProps = {
  /** The live session */
  session: DrinkingSession;

  /** The people behind its rounds. Absent with joined sessions off. */
  profiles: RoundProfiles | undefined;

  /**
   * Whether the place is free and in sight. The note waits while the bar there
   * offers an undo, and while a sheet covers it.
   */
  isVisible: boolean;

  /** The one drink the note is about isn't the user's */
  onNotMine: (drink: PouredDrink) => void;

  /** Show the session's drinks, to look through the several it is about */
  onShow: () => void;

  /** Whether its action comes first, as in `SessionUndoToast` */
  isActionFirst?: boolean;
};

/** Whether a screen reader is on, which the web has no way to tell. */
function getIsScreenReaderOn(): Promise<boolean> {
  return getPlatform() === CONST.PLATFORM.WEB
    ? Promise.resolve(false)
    : AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
}

/**
 * "Kuba logged a beer for you. Not mine", as somebody else's round lands in the
 * session. The same bar as the offer to undo and in the same place, over the
 * totals: clear of the button that adds a drink, and nothing moves for it. The
 * drinks that arrive together make one note, which leads to all of them, since
 * "Not mine" wouldn't say which.
 *
 * It goes by itself after a while, which only counts while it can be seen.
 */
function PouredDrinkNote({
  session,
  profiles,
  isVisible,
  onNotMine,
  onShow,
  isActionFirst = false,
}: PouredDrinkNoteProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isOnScreen = useIsOnScreen();
  const {newDrinks, markSeen} = usePouredDrinkNote(session);

  const isShown = isVisible && isOnScreen && newDrinks.length > 0;
  const message = isShown
    ? getPouredDrinksText(newDrinks, profiles, translate)
    : null;
  // Another drink that arrives meanwhile starts the time over.
  const shownIDs = isShown
    ? newDrinks.map(({entryId}) => entryId).join(',')
    : null;

  // The clock runs once for a set of drinks, whatever else changes in the
  // session, and what it ends with is about the latest of them.
  const markSeenRef = useRef(markSeen);
  useEffect(() => {
    markSeenRef.current = markSeen;
  }, [markSeen]);
  useEffect(() => {
    if (!shownIDs) {
      return;
    }
    const goAway = () => markSeenRef.current();
    let timer = setTimeout(goAway, CONST.JOINED_SESSION.POURED_NOTE_MS);
    let isGone = false;
    getIsScreenReaderOn().then(isOn => {
      if (!isOn || isGone) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(goAway, CONST.SESSION.UNDO_WINDOW_EXTENDED_MS);
    });
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [shownIDs]);

  // iOS has no live regions, so there it has to be said out loud.
  useEffect(() => {
    if (!message || getPlatform() !== CONST.PLATFORM.IOS) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  if (!message) {
    return null;
  }

  const [drink] = newDrinks;
  const isOne = newDrinks.length === 1;
  const label = translate(
    isOne ? 'sharedSessionTable.notMine' : 'joinedSession.rounds.show',
  );
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.sessionToast,
        isActionFirst && styles.sessionToastActionFirst,
      ]}
      testID="poured-drink-note">
      <Text style={styles.sessionToastText} numberOfLines={2}>
        {message}
      </Text>
      <PressableWithFeedback
        accessibilityLabel={label}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => {
          markSeen();
          if (isOne) {
            onNotMine(drink);
          } else {
            onShow();
          }
        }}
        style={styles.sessionToastAction}
        testID="poured-drink-note-action">
        <Text style={styles.sessionToastActionText}>{label}</Text>
      </PressableWithFeedback>
    </View>
  );
}

PouredDrinkNote.displayName = 'PouredDrinkNote';

export default PouredDrinkNote;
export type {PouredDrinkNoteProps};
