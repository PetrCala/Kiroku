import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type SessionsLinkProps = {
  /** "1 session" */
  text: string;
  onPress: () => void;
  testID: string;
};

/** Opens the sessions behind the bar that's selected. */
function SessionsLink({text, onPress, testID}: SessionsLinkProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <PressableWithFeedback
      onPress={onPress}
      role={CONST.ROLE.BUTTON}
      accessibilityLabel={text}
      style={styles.statsLinkTarget}
      testID={testID}>
      <View style={styles.statsLink}>
        <Text style={styles.statsLinkText}>{text}</Text>
        <Icon
          src={KirokuIcons.ArrowRight}
          fill={theme.textSupporting}
          width={14}
          height={14}
        />
      </View>
    </PressableWithFeedback>
  );
}

SessionsLink.displayName = 'SessionsLink';

export default SessionsLink;
