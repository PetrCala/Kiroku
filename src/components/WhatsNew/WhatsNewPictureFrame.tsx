import React, {useRef} from 'react';
import {View} from 'react-native';
import useInert from '@hooks/useInert';
import useThemeStyles from '@hooks/useThemeStyles';
import type {WhatsNewPicture} from '@libs/WhatsNew';
import WHATS_NEW_PICTURES from './pictures';

type WhatsNewPictureFrameProps = {
  /** Which picture, by the name the notes have for it */
  picture: WhatsNewPicture;
};

/**
 * The picture at the top of a big release's screen (docs/whats-new.md, 8.2): the
 * feature itself at 60%, on a sheet that the band's lower edge cuts off, as if
 * it went on.
 *
 * It's made of the app's real components, buttons included, and none of them can
 * be reached: not by a tap, not with Tab, and not by a screen reader.
 */
function WhatsNewPictureFrame({picture}: WhatsNewPictureFrameProps) {
  const styles = useThemeStyles();
  const ref = useRef<View>(null);
  useInert(ref, true);
  const Picture = WHATS_NEW_PICTURES[picture];

  return (
    <View
      ref={ref}
      style={styles.whatsNewPicture}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="whats-new-picture">
      <View style={styles.whatsNewPictureSheet}>
        <View style={styles.whatsNewPictureContent}>
          <Picture />
        </View>
      </View>
    </View>
  );
}

WhatsNewPictureFrame.displayName = 'WhatsNewPictureFrame';

export default WhatsNewPictureFrame;
