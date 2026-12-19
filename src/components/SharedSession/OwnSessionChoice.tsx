import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import type {OwnSessionMode} from '@hooks/useSharedSessionJoin';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type OwnSessionChoiceProps = {
  /** How many drinks the joiner's own session holds */
  drinkCount: number;

  /** The chosen answer */
  value: OwnSessionMode;

  /** Called with the answer that was tapped */
  onChange: (value: OwnSessionMode) => void;

  /** Whether the answers can be changed (not while joining) */
  isDisabled?: boolean;
};

/**
 * What happens to the joiner's own live session when they join a shared one
 * (RFC §7.5, decision 22): its drinks move in, the first answer, or it stays
 * separate. Two answers in boxes, the same look as the session visibility
 * choice, so a choice reads the same everywhere in the app.
 */
function OwnSessionChoice({
  drinkCount,
  value,
  onChange,
  isDisabled = false,
}: OwnSessionChoiceProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const options: Array<{
    mode: OwnSessionMode;
    title: string;
    description: string;
  }> = [
    {
      mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE,
      title: translate('sharedSessionJoin.ownSession.move', {drinkCount}),
      description: translate('sharedSessionJoin.ownSession.moveDescription'),
    },
    {
      mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP,
      title: translate('sharedSessionJoin.ownSession.keep'),
      description: translate('sharedSessionJoin.ownSession.keepDescription'),
    },
  ];

  return (
    <View
      role={CONST.ROLE.RADIOGROUP}
      aria-label={translate('sharedSessionJoin.ownSession.label')}
      style={styles.sessionVisibilityChoices}>
      {options.map(option => {
        const isChosen = option.mode === value;
        return (
          <PressableWithFeedback
            key={option.mode}
            accessibilityLabel={`${option.title}, ${option.description}`}
            role={CONST.ROLE.RADIO}
            aria-checked={isChosen}
            disabled={isDisabled}
            onPress={() => onChange(option.mode)}
            style={[
              styles.sessionVisibilityChoice,
              isChosen && styles.sessionVisibilityChoiceChosen,
            ]}
            testID={`shared-session-own-session-${option.mode}`}>
            <View
              style={[
                styles.sessionVisibilityChoiceRing,
                isChosen && styles.sessionVisibilityChoiceChosen,
              ]}>
              {isChosen ? (
                <View style={styles.sessionVisibilityChoiceDot} />
              ) : null}
            </View>
            <View style={styles.flex1}>
              <Text style={styles.sessionVisibilityChoiceTitle}>
                {option.title}
              </Text>
              <Text style={styles.mutedTextLabel}>{option.description}</Text>
            </View>
          </PressableWithFeedback>
        );
      })}
    </View>
  );
}

OwnSessionChoice.displayName = 'OwnSessionChoice';

export default OwnSessionChoice;
