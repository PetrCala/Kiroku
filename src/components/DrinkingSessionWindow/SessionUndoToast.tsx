import React from 'react';
import {View} from 'react-native';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import type {UndoOffer} from './useSessionUndo';

type SessionUndoToastProps = {
  /** What just happened, or `null` when there is nothing to undo */
  offer: UndoOffer | null;

  /** Take it back */
  onUndo: (offer: UndoOffer) => void;

  /**
   * Whether "Undo" comes first, with the bar at the right edge. For a screen
   * with a control of its own at that edge (`OneTapPanel`'s "All 5"): a tap meant
   * for that one must not land on "Undo", nor the other way round.
   */
  isActionFirst?: boolean;
};

function getMessage(
  offer: UndoOffer,
  translate: LocaleContextProps['translate'],
): string {
  const drinkName = (drinkKey: DrinkKey) =>
    translate(findDrinkNameTranslationKey(drinkKey));

  switch (offer.kind) {
    case 'drinkDeclined':
      return translate('sharedSessionTable.drinkDeclined', {
        drink: drinkName(offer.entry.key),
      });
    case 'drinkGiven':
      return translate('sharedSessionTable.drinkGiven', {
        drink: drinkName(offer.entry.key),
      });
    case 'roundAdded':
      return translate('sharedSessionTable.roundAdded', {
        drink: drinkName(offer.drinkKey),
        count: offer.count,
      });
    case 'roundRemoved':
      return translate('sharedSessionTable.roundRemoved');
    case 'joinedRoundRemoved':
      return translate('joinedSession.rounds.removedForAll');
    case 'roundRefused':
      return translate('sharedSessionTable.roundOverLimit', {
        count: CONST.MAX_ALLOWED_UNITS,
      });
    case 'claimRefused':
      return translate('sharedSessionClaims.overLimit', {
        count: CONST.MAX_ALLOWED_UNITS,
      });
    case 'undoRefused':
      return translate('morningRecap.question.full', {
        maxUnits: CONST.MAX_ALLOWED_UNITS,
      });
    case 'drinkRemoved':
    case 'drinkCountReduced':
    default:
      return translate('liveSessionScreen.drinkRemoved', {
        drink: drinkName(offer.entry.key),
      });
  }
}

/**
 * "Beer removed. Undo" for a few seconds after a drink is taken out, and the
 * same after a round is logged or removed, or a drink is handed on. A round
 * that couldn't be logged, or a claim that didn't fit, says so in the same place.
 *
 * None of these asks anything first: a swipe or one button does it. This is
 * what makes that safe. It floats over the bottom of whatever holds it, so
 * nothing moves when it comes and goes, and it expires on its own
 * (`useSessionUndo`) so it is never mistaken for a permanent control.
 */
function SessionUndoToast({
  offer,
  onUndo,
  isActionFirst = false,
}: SessionUndoToastProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  if (!offer) {
    return null;
  }

  // Nothing was logged, claimed or brought back, so there is nothing to undo.
  if (
    offer.kind === 'roundRefused' ||
    offer.kind === 'claimRefused' ||
    offer.kind === 'undoRefused'
  ) {
    return (
      <View
        accessibilityLiveRegion="polite"
        style={[styles.sessionToast, styles.sessionToastWithoutAction]}
        testID="session-round-refused">
        <Text style={styles.sessionToastText} numberOfLines={2}>
          {getMessage(offer, translate)}
        </Text>
      </View>
    );
  }

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.sessionToast,
        isActionFirst && styles.sessionToastActionFirst,
      ]}
      testID="session-undo-toast">
      <Text style={styles.sessionToastText} numberOfLines={1}>
        {getMessage(offer, translate)}
      </Text>
      <PressableWithFeedback
        accessibilityLabel={translate('liveSessionScreen.undo')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => onUndo(offer)}
        style={styles.sessionToastAction}
        testID="session-undo">
        <Text style={styles.sessionToastActionText}>
          {translate('liveSessionScreen.undo')}
        </Text>
      </PressableWithFeedback>
    </View>
  );
}

SessionUndoToast.displayName = 'SessionUndoToast';

export default SessionUndoToast;
export type {SessionUndoToastProps};
