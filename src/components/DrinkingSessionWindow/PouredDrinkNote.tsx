import React, {useEffect, useRef} from 'react';
import {AccessibilityInfo, View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import type {RoundProfiles} from '@hooks/useRoundProfiles';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import {getPouredDrinksText} from '@libs/JoinedRoundText';
import type {PouredDrink} from '@libs/JoinedSessionDrinks';
import CONST from '@src/CONST';

type PouredDrinkNoteProps = {
  /**
   * The drinks to tell of, the earliest first (`useShownPouredDrinks`). None while
   * the place isn't free or in sight: the note waits while the bar there offers
   * an undo, and while a sheet covers it.
   */
  drinks: PouredDrink[];

  /** The user has been told of them */
  markSeen: () => void;

  /** The people behind its rounds. Absent with joined sessions off. */
  profiles: RoundProfiles | undefined;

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
  drinks,
  markSeen,
  profiles,
  onNotMine,
  onShow,
  isActionFirst = false,
}: PouredDrinkNoteProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const isShown = drinks.length > 0;
  const message = isShown
    ? getPouredDrinksText(drinks, profiles, translate)
    : null;
  // Another drink that arrives meanwhile starts the time over.
  const shownIDs = isShown
    ? drinks.map(({entryId}) => entryId).join(',')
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

  const [drink] = drinks;
  const isOne = drinks.length === 1;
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
