import {GlassView, isLiquidGlassAvailable} from 'expo-glass-effect';
import React from 'react';
import {Keyboard, StyleSheet, View} from 'react-native';
import Header from '@components/Header';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PressableWithoutFeedback from '@components/Pressable/PressableWithoutFeedback';
import ThreeDotsMenu from '@components/ThreeDotsMenu';
import Tooltip from '@components/Tooltip';
import useKeyboardState from '@hooks/useKeyboardState';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type HeaderWithBackButtonProps from './types';

// iOS 26 ships native Liquid Glass; older iOS and Android do not. The value is
// fixed for the session, so it's evaluated once at module load.
const SUPPORTS_LIQUID_GLASS = isLiquidGlassAvailable();

function HeaderWithBackButton({
  iconFill,
  onBackButtonPress = () => Navigation.goBack(),
  onCloseButtonPress = () => Navigation.dismissModal(),
  shouldShowBackButton = true,
  shouldAlignTitleStart = false,
  shouldShowBorderBottom = false,
  shouldShowCloseButton = false,
  shouldSetModalVisibility = true,
  shouldShowThreeDotsButton = false,
  subtitle = '',
  title = '',
  threeDotsAnchorPosition = {
    vertical: 0,
    horizontal: 0,
  },
  threeDotsMenuItems = [],
  children = null,
  customRightButton = null,
  style,
  shouldUseGlassBackground = false,
}: HeaderWithBackButtonProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isKeyboardShown} = useKeyboardState();

  return (
    <View
      // Hover on some part of close icons will not work on Electron if dragArea is true
      // https://github.com/Expensify/App/issues/29598
      dataSet={{dragArea: false}}
      style={[
        styles.headerBar,
        shouldShowBorderBottom && styles.borderBottom,
        shouldShowBackButton && [styles.pl2, styles.pr2],
        // With no back button, a start-aligned title would sit on the screen
        // edge; match the right side's pr5.
        !shouldShowBackButton && shouldAlignTitleStart && styles.pl5,
        style,
      ]}>
      {shouldUseGlassBackground && SUPPORTS_LIQUID_GLASS && (
        <GlassView
          style={StyleSheet.absoluteFill}
          glassEffectStyle="regular"
          colorScheme={theme.colorScheme}
        />
      )}
      <View
        style={[
          styles.dFlex,
          styles.flexRow,
          styles.alignItemsCenter,
          styles.flexGrow1,
          styles.justifyContentBetween,
          styles.overflowHidden,
        ]}>
        {shouldShowBackButton && (
          <Tooltip text={translate('common.back')}>
            <PressableWithoutFeedback
              onPress={() => {
                if (isKeyboardShown) {
                  Keyboard.dismiss();
                }
                onBackButtonPress();
              }}
              style={[styles.touchableButtonImage]}
              role="button"
              accessibilityLabel={translate('common.back')}
              nativeID={CONST.BACK_BUTTON_NATIVE_ID}>
              <Icon
                src={KirokuIcons.BackArrow}
                width={variables.iconBottomBar}
                height={variables.iconBottomBar}
                fill={iconFill ?? theme.heading}
              />
            </PressableWithoutFeedback>
          </Tooltip>
        )}
        <Header
          title={title}
          subtitle={subtitle}
          // Default end-alignment parks the title by the right-side actions;
          // `shouldAlignTitleStart` keeps it next to the back button instead.
          containerStyles={
            shouldAlignTitleStart ? undefined : styles.justifyContentEnd
          }
        />
        <View style={[styles.flexRow, styles.pr5, styles.alignItemsCenter]}>
          {children}
          {shouldShowThreeDotsButton && (
            <ThreeDotsMenu
              menuItems={threeDotsMenuItems}
              anchorPosition={threeDotsAnchorPosition}
              shouldSetModalVisibility={shouldSetModalVisibility}
            />
          )}
          {shouldShowCloseButton && (
            <Tooltip text={translate('common.close')}>
              <PressableWithoutFeedback
                onPress={onCloseButtonPress}
                style={[styles.touchableButtonImage]}
                role={CONST.ROLE.BUTTON}
                accessibilityLabel={translate('common.close')}>
                <Icon src={KirokuIcons.Close} fill={iconFill ?? theme.icon} />
              </PressableWithoutFeedback>
            </Tooltip>
          )}
          {customRightButton && customRightButton}
        </View>
      </View>
    </View>
  );
}

HeaderWithBackButton.displayName = 'HeaderWithBackButton';

export default HeaderWithBackButton;
