import React, {useState} from 'react';
import {View} from 'react-native';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import useThemeStyles from '@hooks/useThemeStyles';
import PlusFullScreenAd from './PlusFullScreenAd';

type PlusFullScreenHostProps = {
  /** Every screen of the app */
  children: React.ReactNode;
};

/**
 * Puts our own page over the screens of the app (`PlusFullScreenAd`), and keeps
 * a screen reader away from them for as long as it's up. The screens themselves
 * don't render for that. With the plan off there's no page to wait for.
 */
function PlusFullScreenHost({children}: PlusFullScreenHostProps) {
  const styles = useThemeStyles();
  const isPlanOn = useIsPlusPlanOn();
  const [isCovered, setIsCovered] = useState(false);
  return (
    <>
      <View
        // Always a view of its own, or Android would move all the screens into
        // a new one as the page comes up.
        collapsable={false}
        // For Android. iOS goes by the page, and the web keeps the focus in it.
        importantForAccessibility={isCovered ? 'no-hide-descendants' : 'auto'}
        style={styles.flex1}
        testID="plus-full-screen-below">
        {children}
      </View>
      {!!isPlanOn && <PlusFullScreenAd onCover={setIsCovered} />}
    </>
  );
}

PlusFullScreenHost.displayName = 'PlusFullScreenHost';

export default PlusFullScreenHost;
