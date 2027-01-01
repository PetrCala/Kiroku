import React from 'react';
import type {Ref} from 'react';
import {View} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';

type ScreensBelowProps = {
  /** Every screen of the app */
  children: React.ReactNode;

  /** Whether a page lies over them, all the way up */
  isCovered: boolean;

  /** For a page that does more with them */
  ref?: Ref<View>;

  testID: string;
};

/**
 * The screens of the app, under a page that's drawn over all of them and isn't
 * a native modal. It keeps a screen reader away from them for as long as the
 * page is up, and they don't render for that.
 */
function ScreensBelow({children, isCovered, ref, testID}: ScreensBelowProps) {
  const styles = useThemeStyles();
  return (
    <View
      ref={ref}
      // Always a view of its own, or Android would move all the screens into
      // a new one as the page comes up.
      collapsable={false}
      // For Android. iOS goes by the page, and the web keeps the focus in it.
      importantForAccessibility={isCovered ? 'no-hide-descendants' : 'auto'}
      style={styles.flex1}
      testID={testID}>
      {children}
    </View>
  );
}

ScreensBelow.displayName = 'ScreensBelow';

export default ScreensBelow;
