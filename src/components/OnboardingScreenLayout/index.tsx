import React, {useCallback, useEffect, useState} from 'react';
import {BackHandler, View} from 'react-native';
import Button from '@components/Button';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PressableWithoutFeedback from '@components/Pressable/PressableWithoutFeedback';
import ScreenWrapper from '@components/ScreenWrapper';
import SignOutConfirmModal from '@components/SignOutConfirmModal';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useLocalize from '@hooks/useLocalize';
import useOnboardingStep from '@hooks/useOnboardingStep';
import type {OnboardingScreenName} from '@hooks/useOnboardingStep';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import * as Session from '@userActions/Session';

type OnboardingScreenLayoutProps = {
  /**
   * The screen this lays out. Its place in the flow gives the step counter, and
   * the first one has no back arrow and ignores the hardware back press.
   */
  screen: OnboardingScreenName;

  /** Where the back arrow and the hardware back press lead, if not to the screen below */
  onBack?: () => void;

  /** testID forwarded to the ScreenWrapper for test discovery */
  testID: string;

  /** Whether the ScreenWrapper renders its bottom-docked offline indicator */
  shouldShowOfflineIndicator?: boolean;

  /** Screen body */
  children: React.ReactNode;
};

function goBack() {
  Navigation.goBack();
}

function OnboardingScreenLayout({
  screen,
  onBack = goBack,
  testID,
  shouldShowOfflineIndicator = true,
  children,
}: OnboardingScreenLayoutProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const {currentStep, totalSteps} = useOnboardingStep(screen);
  const isFirstScreen = currentStep === 1;
  const [isSignOutConfirmVisible, setIsSignOutConfirmVisible] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    // BackHandler is native-only; on web it warns and no-ops, so skip it.
    if (getPlatform() === CONST.PLATFORM.WEB) {
      return;
    }
    const backAction = () => {
      if (isFirstScreen) {
        return true;
      }
      onBack();
      return true;
    };

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      backAction,
    );

    return () => {
      subscription.remove();
    };
  }, [isFirstScreen, onBack]);

  const onSignOutConfirm = useCallback(() => {
    (async () => {
      setIsSignOutConfirmVisible(false);
      setIsSigningOut(true);
      await Session.signOut(auth);
      setIsSigningOut(false);
    })();
  }, [auth]);

  if (isSigningOut) {
    return (
      <FullScreenLoadingIndicator
        loadingText={translate('settingsScreen.signingOut')}
      />
    );
  }

  return (
    <ScreenWrapper
      testID={testID}
      shouldShowOfflineIndicator={shouldShowOfflineIndicator}>
      <View
        style={[
          styles.flexRow,
          styles.justifyContentBetween,
          styles.alignItemsCenter,
          styles.ph5,
          styles.pv3,
        ]}>
        <View style={[styles.flexRow, styles.alignItemsCenter, styles.flex1]}>
          {!isFirstScreen && (
            <PressableWithoutFeedback
              onPress={onBack}
              accessibilityLabel={translate('common.back')}
              role="button"
              style={[styles.mr2]}>
              <Icon src={KirokuIcons.BackArrow} fill={theme.icon} />
            </PressableWithoutFeedback>
          )}
          <View style={[styles.flex1]}>
            <Text style={[styles.textHeadlineH1]}>
              {translate('onboarding.title')}
            </Text>
            <Text style={[styles.textLabelSupporting]}>
              {translate('onboarding.stepCounter', {
                currentStep,
                totalSteps,
              })}
            </Text>
          </View>
        </View>
        <Button
          small
          text={translate('settingsScreen.signOut')}
          onPress={() => setIsSignOutConfirmVisible(true)}
          style={styles.buttonSmall}
        />
      </View>
      {children}
      <SignOutConfirmModal
        isVisible={isSignOutConfirmVisible}
        onConfirm={onSignOutConfirm}
        onCancel={() => setIsSignOutConfirmVisible(false)}
      />
    </ScreenWrapper>
  );
}

OnboardingScreenLayout.displayName = 'OnboardingScreenLayout';

export default OnboardingScreenLayout;
