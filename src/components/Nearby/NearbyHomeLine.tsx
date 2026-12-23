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
  getIsLocationRough,
  subscribeToLocationRough,
} from '@libs/Nearby/roughLocation';
import * as Nearby from '@userActions/Nearby';
import CONST from '@src/CONST';

const LOCATION_ICON_SIZE = 14;

/**
 * One slim line under the live session on Home while the phone's square is
 * being sent: that it's on, for how many friends, and Turn off
 * (docs/nearby-join.md, 3.2). It's how somebody notices that this was turned on
 * for them, so it shows whenever something is sent and never otherwise.
 */
function NearbyHomeLine() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {takesPart, pickedFriendIDs} = useNearbyFriends();
  const {access} = useLocationAccess();
  const isLocationRough = useSyncExternalStore(
    subscribeToLocationRough,
    getIsLocationRough,
  );

  if (!takesPart || access !== 'precise' || isLocationRough) {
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
          count: pickedFriendIDs.length,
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

NearbyHomeLine.displayName = 'NearbyHomeLine';

export default NearbyHomeLine;
