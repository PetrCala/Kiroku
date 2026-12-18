import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {SessionVisibility} from '@src/types/onyx';
import {PressableWithFeedback} from './Pressable';
import Text from './Text';

type SessionVisibilityChoiceProps = {
  /** The answer that's chosen */
  value: SessionVisibility;

  /** Called with the answer that was tapped */
  onChange: (value: SessionVisibility) => void;

  /** What a screen reader calls the group: the question it answers */
  accessibilityLabel: string;

  /** Around the two answers */
  style?: StyleProp<ViewStyle>;
};

type Option = {
  value: SessionVisibility;
  title: TranslationPaths;
  description: TranslationPaths;
};

const OPTIONS: Option[] = [
  {
    value: CONST.SESSION.VISIBILITY.FRIENDS,
    title: 'sessionVisibilityChoice.friends.title',
    description: 'sessionVisibilityChoice.friends.description',
  },
  {
    value: CONST.SESSION.VISIBILITY.PRIVATE,
    title: 'sessionVisibilityChoice.private.title',
    description: 'sessionVisibilityChoice.private.description',
  },
];

/**
 * Who sees a user's new sessions, friends or only them, as two answers in
 * boxes (docs/session-feed.md, 8.10). The one-time screen before the feed
 * asks it, and Settings > Privacy keeps the same control for later.
 *
 * It sets a default for sessions yet to come. A single session is made
 * private on its own page.
 */
function SessionVisibilityChoice({
  value,
  onChange,
  accessibilityLabel,
  style,
}: SessionVisibilityChoiceProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View
      role={CONST.ROLE.RADIOGROUP}
      aria-label={accessibilityLabel}
      style={[styles.sessionVisibilityChoices, style]}>
      {OPTIONS.map(option => {
        const isChosen = option.value === value;
        const title = translate(option.title);
        const description = translate(option.description);
        return (
          <PressableWithFeedback
            key={option.value}
            accessibilityLabel={`${title}, ${description}`}
            role={CONST.ROLE.RADIO}
            aria-checked={isChosen}
            onPress={() => onChange(option.value)}
            style={[
              styles.sessionVisibilityChoice,
              isChosen && styles.sessionVisibilityChoiceChosen,
            ]}
            testID={`session-visibility-choice-${option.value}`}>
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
              <Text style={styles.sessionVisibilityChoiceTitle}>{title}</Text>
              <Text style={styles.mutedTextLabel}>{description}</Text>
            </View>
          </PressableWithFeedback>
        );
      })}
    </View>
  );
}

SessionVisibilityChoice.displayName = 'SessionVisibilityChoice';

export default SessionVisibilityChoice;
export type {SessionVisibilityChoiceProps};
