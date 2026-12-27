import React, {useEffect} from 'react';
import {AccessibilityInfo, View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

type RecapAnnouncerProps = {
  /** Read out whenever it changes. Empty when there's nothing to say. */
  message: string;
};

/** Says what a tap did to somebody who can't see it. */
function RecapAnnouncer({message}: RecapAnnouncerProps) {
  const styles = useThemeStyles();
  const isWeb = getPlatform() === CONST.PLATFORM.WEB;

  useEffect(() => {
    if (isWeb || !message) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(message);
  }, [isWeb, message]);

  if (!isWeb) {
    return null;
  }
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.recapAnnouncement, styles.pointerEventsNone]}
      testID="recap-announcement">
      <Text>{message}</Text>
    </View>
  );
}

RecapAnnouncer.displayName = 'RecapAnnouncer';

export default RecapAnnouncer;
