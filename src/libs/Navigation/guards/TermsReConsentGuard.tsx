import React, {useCallback} from 'react';
import Modal from '@components/Modal';
import SafeAreaConsumer from '@components/SafeAreaConsumer';
import TermsScreenContent from '@components/TermsScreenContent';
import useLocalize from '@hooks/useLocalize';
import useTermsReConsent from '@hooks/useTermsReConsent';
import useThemeStyles from '@hooks/useThemeStyles';
import * as Onboarding from '@userActions/Onboarding';
import CONST from '@src/CONST';
import {View} from 'react-native';

/**
 * Prompts users who have already completed onboarding but whose accepted
 * Terms & Conditions version is stale. Renders a non-dismissable modal
 * **outside** the onboarding modal navigator so new-account onboarding and
 * post-onboarding re-consent stay independent flows.
 */
function TermsReConsentGuard() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {shouldPrompt} = useTermsReConsent();

  const handleAccept = useCallback(() => {
    Onboarding.acceptTerms();
  }, []);

  if (!shouldPrompt) {
    return null;
  }

  return (
    <SafeAreaConsumer>
      {({safeAreaPaddingBottomStyle}) => (
        <Modal
          isVisible
          type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
          onClose={() => {}}
          onDismiss={() => {}}
          innerContainerStyle={styles.termsReConsentModalContainer}>
          <View style={safeAreaPaddingBottomStyle}>
            <TermsScreenContent
              title={translate('agreeToTerms.title')}
              onAccept={handleAccept}
            />
          </View>
        </Modal>
      )}
    </SafeAreaConsumer>
  );
}

TermsReConsentGuard.displayName = 'TermsReConsentGuard';

export default TermsReConsentGuard;
