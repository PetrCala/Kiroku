import React, {useSyncExternalStore} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useLocationAccess from '@hooks/useLocationAccess';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  getLocationProblem,
  subscribeToLocationProblem,
} from '@libs/Nearby/locationProblem';
import * as Nearby from '@userActions/Nearby';
import CONST from '@src/CONST';

const LOCATION_ICON_SIZE = 14;

type SendingLineProps = {
  /** How many friends it's on for */
  friendCount: number;
};

/** The line itself, for somebody who takes part. */
function SendingLine({friendCount}: SendingLineProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {access} = useLocationAccess();
  const locationProblem = useSyncExternalStore(
    subscribeToLocationProblem,
    getLocationProblem,
  );

  if (access !== 'precise' || locationProblem) {
    return null;
  }

  return (
    <View
      style={[styles.flexRow, styles.alignItemsCenter, styles.pl3]}
      testID="nearby-home-line">
      <Icon
        src={KirokuIcons.Location}
        width={LOCATION_ICON_SIZE}
        height={LOCATION_ICON_SIZE}
        fill={theme.icon}
      />
      <Text
        style={[styles.textLabelSupporting, styles.flex1, styles.ml2]}
        numberOfLines={1}
        testID="nearby-home-line-status">
        {translate('nearbyFriends.homeLine.status', {
          count: friendCount,
        })}
      </Text>
      <PressableWithFeedback
        accessibilityLabel={translate('nearbyFriends.homeLine.turnOffA11y')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() => {
          Nearby.turnOffNearby();
        }}
        testID="nearby-home-line-turn-off"
        style={styles.nearbyHomeLineButton}>
        <Text style={[styles.textLabelSupporting, styles.textStrong]}>
          {translate('nearbyFriends.homeLine.turnOff')}
        </Text>
      </PressableWithFeedback>
    </View>
  );
}

/**
 * One slim line under the live session on Home while the phone's square is
 * being sent: that it's on, for how many friends, and Turn off
 * (docs/nearby-join.md, 3.2). It's how somebody notices that this was turned on
 * for them, so it shows whenever a square is sent or the last one can still
 * match, and never otherwise. The system permission is looked up only for
 * somebody who takes part.
 */
function NearbyHomeLine() {
  const {takesPart, pickedFriendIDs} = useNearbyFriends();
  return takesPart ? (
    <SendingLine friendCount={pickedFriendIDs.length} />
  ) : null;
}

NearbyHomeLine.displayName = 'NearbyHomeLine';

export default NearbyHomeLine;
