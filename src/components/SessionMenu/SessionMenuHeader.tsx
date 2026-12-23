import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useSessionDescription from '@hooks/useSessionDescription';
import useThemeStyles from '@hooks/useThemeStyles';
import type {DrinkingSession} from '@src/types/onyx';

type SessionMenuHeaderProps = {
  session: DrinkingSession;
};

/** Which session the menu is about: "Friday · Dec 11, 6 units". */
function SessionMenuHeader({session}: SessionMenuHeaderProps) {
  const styles = useThemeStyles();
  const {name, day, units} = useSessionDescription(session);

  return (
    <View style={[styles.ph5, styles.pb3]} testID="session-menu-header">
      <Text style={styles.mutedTextLabel} numberOfLines={1}>
        <Text style={[styles.textLabel, styles.textStrong]}>{name}</Text>
        {` · ${day}, ${units}`}
      </Text>
    </View>
  );
}

SessionMenuHeader.displayName = 'SessionMenuHeader';

export default SessionMenuHeader;
