import React, {useCallback, useEffect, useState} from 'react';
import {BackHandler, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {StackNavigationProp} from '@react-navigation/stack';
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
import type {OnboardingModalNavigatorParamList} from '@libs/Navigation/types';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import * as Session from '@userActions/Session';

type OnboardingScreenLayoutProps = {
  /**
   * The screen this lays out. Its place in the flow gives the step counter and
   * where back leads: to the step before, or nowhere from the first one.
   */
  screen: OnboardingScreenName;

  /** testID forwarded to the ScreenWrapper for test discovery */
  testID: string;

  /** Whether the ScreenWrapper renders its bottom-docked offline indicator */
  shouldShowOfflineIndicator?: boolean;

  /** Screen body */
  children: React.ReactNode;
};

function OnboardingScreenLayout({
  screen,
  testID,
  shouldShowOfflineIndicator = true,
  children,
}: OnboardingScreenLayoutProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const navigation =
    useNavigation<StackNavigationProp<OnboardingModalNavigatorParamList>>();
  // Back goes to the step before by name, not to whatever screen lies below.
  // That one depends on how onboarding was opened, and going back from a stack
  // of one would close the modal unfinished.
  const {currentStep, totalSteps, previousScreen} = useOnboardingStep(screen);
  const [isSignOutConfirmVisible, setIsSignOutConfirmVisible] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    // BackHandler is native-only; on web it warns and no-ops, so skip it.
    if (getPlatform() === CONST.PLATFORM.WEB) {
      return;
    }
    const backAction = () => {
      if (previousScreen) {
        navigation.popTo(previousScreen);
      }
      return true;
    };

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      backAction,
    );

    return () => {
      subscription.remove();
    };
  }, [navigation, previousScreen]);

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
          {!!previousScreen && (
            <PressableWithoutFeedback
              onPress={() => navigation.popTo(previousScreen)}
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
