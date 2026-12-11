import React, {useEffect} from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';

type RemovedDrinkToastProps = {
  /** The drink just removed, or `null` when there is nothing to undo */
  removed: SessionEntryWithId | null;

  /** Put the drink back */
  onUndo: (entry: SessionEntryWithId) => void;

  /** Stop offering the undo (the window elapsed). Must keep its identity
   *  between renders. */
  onExpire: () => void;
};

/**
 * "Beer removed. Undo" for a few seconds after a drink is taken out.
 *
 * Removing a drink asks nothing first: a swipe or one button does it. This is
 * what makes that safe. It floats over the bottom of the list, so nothing on
 * the screen moves when it comes and goes, and it expires on its own so it is
 * never mistaken for a permanent control. Past the window the drink can still
 * be added again at its time.
 */
function RemovedDrinkToast({
  removed,
  onUndo,
  onExpire,
}: RemovedDrinkToastProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const removedId = removed?.id;

  useEffect(() => {
    if (!removedId) {
      return;
    }
    const timer = setTimeout(onExpire, CONST.SESSION.UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
    // Armed once per removed drink. `onExpire` has to be stable: a new
    // function on every render would re-arm the timer and keep the toast up.
  }, [removedId, onExpire]);

  if (!removed) {
    return null;
  }

  return (
    <View
      accessibilityLiveRegion="polite"
      style={styles.sessionToast}
      testID="removed-drink-toast">
      <Text style={styles.sessionToastText} numberOfLines={1}>
        {translate('liveSessionScreen.drinkRemoved', {
          drink: translate(findDrinkNameTranslationKey(removed.key)),
        })}
      </Text>
      <PressableWithFeedback
        accessibilityLabel={translate('liveSessionScreen.undo')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => onUndo(removed)}
        style={styles.sessionToastAction}
        testID="removed-drink-undo">
        <Text style={styles.sessionToastActionText}>
          {translate('liveSessionScreen.undo')}
        </Text>
      </PressableWithFeedback>
    </View>
  );
}

RemovedDrinkToast.displayName = 'RemovedDrinkToast';

export default RemovedDrinkToast;
export type {RemovedDrinkToastProps};
