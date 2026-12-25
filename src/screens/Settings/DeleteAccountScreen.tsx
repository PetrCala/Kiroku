import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useState} from 'react';
import {View} from 'react-native';
import ConfirmModal from '@components/ConfirmModal';
import FormProvider from '@components/Form/FormProvider';
import InputWrapper from '@components/Form/InputWrapper';
import type {FormInputErrors, FormOnyxValues} from '@components/Form/types';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import useThemeStyles from '@hooks/useThemeStyles';
import isWrongPasswordError from '@libs/isWrongPasswordError';
import Navigation from '@libs/Navigation/Navigation';
import {getOAuthCredential} from '@libs/OAuthCredential';
import type {SettingsNavigatorParamList} from '@navigation/types';
import variables from '@styles/variables';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as ValidationUtils from '@libs/ValidationUtils';
import * as CloseAccount from '@userActions/CloseAccount';
import * as FormActions from '@userActions/FormActions';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type SCREENS from '@src/SCREENS';
import INPUT_IDS from '@src/types/form/CloseAccountForm';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import {useFirebase} from '@context/global/FirebaseContext';
import ERRORS from '@src/ERRORS';
import {getPlusStore, getStoreName} from './Plus/plusTexts';

type DeleteAccountScreenProps = StackScreenProps<
  SettingsNavigatorParamList,
  typeof SCREENS.SETTINGS.DELETE
>;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function DeleteAccountScreen({route}: DeleteAccountScreenProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const {paidIn} = usePlus().state;
  const paidStore = paidIn ? getPlusStore({store: paidIn}) : undefined;

  const currentUser = auth?.currentUser;
  const providerId =
    currentUser?.providerData[0]?.providerId ?? CONST.AUTH_PROVIDER.PASSWORD;
  const isOAuthUser = providerId !== CONST.AUTH_PROVIDER.PASSWORD;
  // Deleting takes a fresh sign-in, which the web can't ask Apple or Google for.
  const canConfirmIdentity = !isOAuthUser || !!getOAuthCredential[providerId];

  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [isConfirmModalVisible, setConfirmModalVisibility] = useState(false);
  const [reasonForLeaving, setReasonForLeaving] = useState('');
  const [password, setPassword] = useState('');

  // Clear the form errors when the screen unmounts. The one under the password
  // also when it opens, for a visit that ended with the app being closed.
  useEffect(() => {
    FormActions.clearErrorFields(ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM);
    return () => {
      FormActions.clearErrorFields(ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM);
      CloseAccount.clearError();
    };
  }, []);

  const hideConfirmModal = () => {
    setConfirmModalVisibility(false);
  };

  const onConfirm = () => {
    (async () => {
      try {
        setLoadingText(translate('deleteAccountScreen.deletingAccount'));
        setIsLoading(true);
        await CloseAccount.closeAccount(
          auth,
          reasonForLeaving,
          password,
          providerId,
        );
        hideConfirmModal();
        setLoadingText('');
        setIsLoading(false);
      } catch (error) {
        setIsLoading(false);
        if (!isOAuthUser && isWrongPasswordError(error)) {
          hideConfirmModal();
          FormActions.setFieldError(
            ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM,
            INPUT_IDS.PASSWORD,
            translate('errors.auth.wrongPassword.message'),
          );
          return;
        }
        // The navigation back to the public screens happens automatically upon Auth state change, so there is no need to call it here
        ErrorUtils.raiseAppError(ERRORS.AUTH.ACCOUNT_DELETION_FAILED, error);
      }
    })();
  };

  const showConfirmModal = (
    values: FormOnyxValues<typeof ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM>,
  ) => {
    setConfirmModalVisibility(true);
    setReasonForLeaving(values.reasonForLeaving);
    setPassword(values.password);
  };

  const validate = (
    values: FormOnyxValues<typeof ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM>,
  ): FormInputErrors<typeof ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM> => {
    if (isOAuthUser) {
      return {};
    }
    return ValidationUtils.getFieldRequiredErrors(values, ['password']);
  };

  if (isLoading) {
    return <FullScreenLoadingIndicator loadingText={loadingText} />;
  }

  if (!canConfirmIdentity) {
    return (
      <ScreenWrapper testID={DeleteAccountScreen.displayName}>
        <HeaderWithBackButton
          title={translate('deleteAccountScreen.deleteAccount')}
          onBackButtonPress={() => Navigation.goBack()}
        />
        <Text style={[styles.mh5]}>
          {translate('deleteAccountScreen.error.unsupportedProvider')}
        </Text>
      </ScreenWrapper>
    );
  }

  let providerName: string;
  if (providerId === CONST.AUTH_PROVIDER.GOOGLE) {
    providerName = translate('common.google');
  } else if (providerId === CONST.AUTH_PROVIDER.APPLE) {
    providerName = translate('common.apple');
  } else {
    providerName = translate('common.signInWith');
  }

  return (
    <ScreenWrapper
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}
      testID={DeleteAccountScreen.displayName}>
      <HeaderWithBackButton
        title={translate('deleteAccountScreen.deleteAccount')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <FormProvider
        formID={ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM}
        validate={validate}
        onSubmit={showConfirmModal}
        submitButtonText={translate('deleteAccountScreen.deleteAccount')}
        style={[styles.flexGrow1, styles.mh5]}
        isSubmitActionDangerous>
        <View style={[styles.flexGrow1]}>
          <Text>{translate('deleteAccountScreen.reasonForLeavingPrompt')}</Text>
          <InputWrapper
            InputComponent={TextInput}
            inputID={INPUT_IDS.REASON_FOR_LEAVING}
            autoGrowHeight
            maxAutoGrowHeight={variables.textInputAutoGrowMaxHeight}
            label={translate('deleteAccountScreen.enterMessageHere')}
            aria-label={translate('deleteAccountScreen.enterMessageHere')}
            role={CONST.ROLE.PRESENTATION}
            // The spinner replaces the form, so what was typed comes back here.
            defaultValue={reasonForLeaving}
            containerStyles={[styles.mt5]}
          />
          {!isOAuthUser ? (
            <>
              <Text style={[styles.mt5]}>
                {translate('deleteAccountScreen.enterPasswordToConfirm')}
              </Text>
              <InputWrapper
                InputComponent={TextInput}
                inputID={INPUT_IDS.PASSWORD}
                autoCapitalize="none"
                label={translate('deleteAccountScreen.enterPassword')}
                aria-label={translate('deleteAccountScreen.enterPassword')}
                role={CONST.ROLE.PRESENTATION}
                defaultValue={password}
                containerStyles={[styles.mt5]}
                autoCorrect={false}
                inputMode={CONST.INPUT_MODE.TEXT}
                secureTextEntry
              />
            </>
          ) : (
            <Text style={[styles.mt5]}>
              {translate('deleteAccountScreen.confirmWithProviderPrompt', {
                provider: providerName,
              })}
            </Text>
          )}
          {!!paidStore && (
            <Text style={[styles.mt5]} testID="plus-delete-note">
              {translate('plus.member.deleteNote', {
                store: getStoreName(paidStore, translate),
              })}
            </Text>
          )}
          <ConfirmModal
            danger
            title={translate('deleteAccountScreen.deleteAccountWarning')}
            onConfirm={onConfirm}
            onCancel={hideConfirmModal}
            isVisible={isConfirmModalVisible}
            prompt={translate(
              'deleteAccountScreen.deleteAccountPermanentlyDeleteData',
            )}
            confirmText={translate('common.yesContinue')}
            cancelText={translate('common.cancel')}
            shouldDisableConfirmButtonWhenOffline
            shouldShowCancelButton
          />
        </View>
      </FormProvider>
    </ScreenWrapper>
  );
}

DeleteAccountScreen.displayName = 'DeleteAccountScreen';

export default DeleteAccountScreen;
