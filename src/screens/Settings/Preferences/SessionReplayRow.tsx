import React from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Switch from '@components/Switch';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {setSessionReplayAutoplay} from '@userActions/SessionReplay';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * "Replay sessions when I open them" (docs/session-replay.md, 3). The choice
 * is kept on this device and is on unless somebody turned it off.
 */
function SessionReplayRow() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [isOn = true] = useOnyx(ONYXKEYS.SESSION_REPLAY_AUTOPLAY, {
    canBeMissing: true,
  });

  return (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.justifyContentBetween,
        styles.mt3,
      ]}
      testID="session-replay-row">
      <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
        <Text style={styles.textNormal}>
          {translate('preferencesScreen.sessionReplay.label')}
        </Text>
        <Text style={[styles.textMicroSupporting, styles.mt1]}>
          {translate('preferencesScreen.sessionReplay.description')}
        </Text>
      </View>
      <Switch
        accessibilityLabel={translate('preferencesScreen.sessionReplay.label')}
        isOn={isOn}
        onToggle={setSessionReplayAutoplay}
      />
    </View>
  );
}

SessionReplayRow.displayName = 'SessionReplayRow';

export default SessionReplayRow;
