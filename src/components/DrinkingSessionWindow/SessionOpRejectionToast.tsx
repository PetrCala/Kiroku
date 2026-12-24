import React, {useEffect} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {isLateDrinkRefusal} from '@libs/LateDrinks';
import getSessionOpRejectionMessage from '@libs/SessionOpRejectionMessage';
import {
  dismissSessionOpRejection,
  markSessionOpRejectionTold,
} from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId, SharedSession} from '@src/types/onyx';

type SessionOpRejectionToastProps = {
  /** The session on screen */
  sessionId: DrinkingSessionId;

  /** The whole shared session, for the names in it */
  sharedSession: SharedSession | undefined;

  /**
   * Whether the user can see it now. A refusal waits until they can: it isn't
   * told, and its time doesn't run, behind another screen or another toast.
   */
  isVisible: boolean;
};

/**
 * Why a change just went away: "Sam already claimed it", for a few seconds.
 *
 * A shared session takes back a change the server refuses, sometimes long after
 * the tap, so without this a drink would vanish for no reason. It floats over
 * the top of the tab and takes no touches, so it never costs a tap meant for
 * what is under it. Refusals show one at a time, the oldest first, and several
 * that read the same (a whole round, say) show as one.
 *
 * A drink that came too late for the session is still the user's to keep. This
 * says where, once, and the record stays: `LateDrinksCard` answers for it.
 */
function SessionOpRejectionToast({
  sessionId,
  sharedSession,
  isVisible,
}: SessionOpRejectionToastProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [rejections] = useOnyx(ONYXKEYS.SESSION_OP_REJECTIONS, {
    canBeMissing: true,
  });

  const waiting = Object.entries(rejections ?? {})
    .filter(
      ([, rejection]) =>
        rejection?.sessionId === sessionId && !rejection.is_told,
    )
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([opId, rejection]) => ({
      opId,
      message: isLateDrinkRefusal(rejection)
        ? translate('lateDrinks.notice')
        : getSessionOpRejectionMessage(rejection, sharedSession, translate),
    }));
  const message = waiting.at(0)?.message;
  // One string, so the clock below starts over only when the refusals do.
  const shownOpIds = waiting
    .filter(rejection => rejection.message === message)
    .map(({opId}) => opId)
    .join(',');
  const areShownLate = message === translate('lateDrinks.notice');

  useEffect(() => {
    if (!isVisible || !shownOpIds) {
      return;
    }
    const timer = setTimeout(() => {
      const answer = areShownLate
        ? markSessionOpRejectionTold
        : dismissSessionOpRejection;
      shownOpIds.split(',').forEach(opId => answer(opId));
    }, CONST.SHARED_SESSION.REJECTION_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [isVisible, shownOpIds, areShownLate]);

  if (!isVisible || !message) {
    return null;
  }

  return (
    <View style={styles.sessionRejectionToastPlace} pointerEvents="none">
      <View
        accessibilityLiveRegion="polite"
        style={[styles.sessionToast, styles.sessionRejectionToast]}
        testID="session-op-rejection-toast">
        <Text style={styles.sessionToastText} numberOfLines={3}>
          {message}
        </Text>
      </View>
    </View>
  );
}

SessionOpRejectionToast.displayName = 'SessionOpRejectionToast';

export default SessionOpRejectionToast;
export type {SessionOpRejectionToastProps};
