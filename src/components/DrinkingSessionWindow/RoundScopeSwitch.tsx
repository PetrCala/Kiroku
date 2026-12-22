import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type RoundScopeSwitchProps = {
  /** Whether the next add is for everyone in the session */
  isForTable: boolean;

  /** Called with who the next add is for */
  onChange: (isForTable: boolean) => void;

  /** How many people the whole table is */
  peopleCount: number;

  /** Whether the screen is short, so the switch takes as little as it can */
  isTight?: boolean;
};

/**
 * The `'scope'` way to log a round (contract 2.6): a switch above the add
 * button that says who the next drink is for, drawn like the screen's tabs.
 * The panel turns it back to "Just me" after every round, so a drink the user
 * adds next is never everybody's by mistake.
 */
function RoundScopeSwitch({
  isForTable,
  onChange,
  peopleCount,
  isTight = false,
}: RoundScopeSwitchProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const choices = [
    {
      key: 'me',
      isChosen: !isForTable,
      value: false,
      label: translate('sharedSessionTable.justMe'),
    },
    {
      key: 'table',
      isChosen: isForTable,
      value: true,
      label: translate('sharedSessionTable.wholeTable', {count: peopleCount}),
    },
  ];

  return (
    <View
      style={[styles.roundScope, isTight && styles.roundScopeTight]}
      accessibilityRole={CONST.ROLE.RADIOGROUP}
      testID="session-round-scope">
      {choices.map(choice => (
        <PressableWithFeedback
          key={choice.key}
          accessibilityLabel={choice.label}
          role={CONST.ROLE.RADIO}
          aria-checked={choice.isChosen}
          onPress={() => onChange(choice.value)}
          wrapperStyle={styles.flex1}
          style={[
            styles.roundScopeChoice,
            choice.isChosen && styles.sessionTabActive,
          ]}
          testID={`round-scope-${choice.key}`}>
          <Text
            style={[
              styles.sessionTabText,
              choice.isChosen && styles.sessionTabTextActive,
            ]}
            numberOfLines={1}>
            {choice.label}
          </Text>
        </PressableWithFeedback>
      ))}
    </View>
  );
}

RoundScopeSwitch.displayName = 'RoundScopeSwitch';

export default RoundScopeSwitch;
export type {RoundScopeSwitchProps};
