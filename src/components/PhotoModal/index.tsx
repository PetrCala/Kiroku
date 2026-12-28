import React from 'react';
import type {ReactNode} from 'react';
// It covers everything, the app's own screens and modals included, and what it
// holds draws its own close button, so it takes React Native's modal directly.
import {Modal} from 'react-native';
import type {ModalProps} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import CustomStatusBarAndBackground from '@components/CustomStatusBarAndBackground';
import ThemeProvider from '@components/ThemeProvider';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type PhotoModalProps = {
  /** Called for Android's back button and the browser's Escape key. */
  onClose: () => void;

  animationType?: ModalProps['animationType'];
  testID: string;
  children: ReactNode;
};

/**
 * The full-screen modal a photo is looked at or cropped in, with room for
 * gestures. What it holds draws its own background, black in both themes.
 */
function PhotoModal({
  onClose,
  animationType = 'fade',
  testID,
  children,
}: PhotoModalProps) {
  const styles = useThemeStyles();

  return (
    <Modal
      visible
      transparent
      animationType={animationType}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down']}
      onRequestClose={onClose}
      testID={testID}>
      {/* It's dark behind the status bar in both themes. */}
      <ThemeProvider theme={CONST.THEME.DARK}>
        <CustomStatusBarAndBackground isNested />
      </ThemeProvider>
      <GestureHandlerRootView style={styles.flex1}>
        {children}
      </GestureHandlerRootView>
    </Modal>
  );
}

PhotoModal.displayName = 'PhotoModal';

export default PhotoModal;
