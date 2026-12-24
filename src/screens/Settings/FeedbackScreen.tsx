import {useCallback} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import showAlert from '@components/Alert';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import * as ValidationUtils from '@libs/ValidationUtils';
import type {SettingsNavigatorParamList} from '@libs/Navigation/types';
import type {FormOnyxValues} from '@src/components/Form/types';
import ONYXKEYS from '@src/ONYXKEYS';
import INPUT_IDS from '@src/types/form/FeedbackForm';
import FormProvider from '@components/Form/FormProvider';
import Text from '@components/Text';
import type {Errors} from '@src/types/onyx/OnyxCommon';
import InputWrapper from '@components/Form/InputWrapper';
import variables from '@src/styles/variables';
import CONST from '@src/CONST';
import TextInput from '@components/TextInput';
import type {StackScreenProps} from '@react-navigation/stack';
import type SCREENS from '@src/SCREENS';
import {submitFeedback} from '@libs/actions/Feedback';

type FeedbackScreenProps = StackScreenProps<
  SettingsNavigatorParamList,
  typeof SCREENS.SETTINGS.DELETE
>;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function FeedbackScreen({route}: FeedbackScreenProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  // The form takes its draft only when it mounts, and after a restart the draft
  // isn't read yet by then, so the form is mounted again once it is.
  const [, draftMetadata] = useOnyx(ONYXKEYS.FORMS.FEEDBACK_FORM_DRAFT);

  const onSubmit = (
    values: FormOnyxValues<typeof ONYXKEYS.FORMS.FEEDBACK_FORM>,
  ) => {
    submitFeedback(values.text);
    Navigation.goBack();
    showAlert(translate('feedbackScreen.sent'));
  };

  const validate = useCallback(
    (values: FormOnyxValues<typeof ONYXKEYS.FORMS.FEEDBACK_FORM>): Errors => {
      const errors = ValidationUtils.getFieldRequiredErrors(values, ['text']);
      return errors;
    },
    [],
  );

  return (
    <ScreenWrapper
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}
      testID={FeedbackScreen.displayName}>
      <HeaderWithBackButton
        title={translate('feedbackScreen.title')}
        shouldShowBackButton
        onBackButtonPress={Navigation.goBack}
      />
      <FormProvider
        key={draftMetadata.status}
        formID={ONYXKEYS.FORMS.FEEDBACK_FORM}
        validate={validate}
        onSubmit={onSubmit}
        submitButtonText={translate('feedbackScreen.submit')}
        style={[styles.flexGrow1, styles.mh5]}>
        <View style={[styles.flexGrow1]}>
          <Text>{translate('feedbackScreen.prompt')}</Text>
          <InputWrapper
            InputComponent={TextInput}
            inputID={INPUT_IDS.TEXT}
            shouldSaveDraft
            autoGrowHeight
            maxAutoGrowHeight={variables.textInputAutoGrowMaxHeight}
            label={translate('feedbackScreen.enterFeedback')}
            aria-label={translate('feedbackScreen.enterFeedback')}
            role={CONST.ROLE.PRESENTATION}
            maxLength={CONST.DESCRIPTION_LIMIT}
            spellCheck={false}
            containerStyles={[styles.mt5]}
          />
        </View>
      </FormProvider>
    </ScreenWrapper>
  );
}

FeedbackScreen.displayName = 'FeedbackScreen';

export default FeedbackScreen;
