import React, {useCallback} from 'react';
import type {StackScreenProps} from '@react-navigation/stack';
import FormProvider from '@components/Form/FormProvider';
import InputWrapper from '@components/Form/InputWrapper';
import type {FormOnyxValues} from '@components/Form/types';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import Text from '@components/Text';
import TextInput from '@components/TextInput';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {isSessionPrivate} from '@libs/SessionVisibility';
import variables from '@src/styles/variables';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type SCREENS from '@src/SCREENS';
import INPUT_IDS from '@src/types/form/SessionCaptionForm';

type SessionCaptionScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SESSION_CAPTION_SCREEN
>;

/**
 * The public text of a session (feed spec 4.3): what friends read on its card
 * on their Home screen. The note is the private one, and the two screens say
 * so, because the difference is the whole point of having both.
 *
 * Reached from the details tab of a live or edited session, so the session is
 * always in a buffer, and the caption is saved the way the note is: offline
 * too, with the session.
 */
function SessionCaptionScreen({route}: SessionCaptionScreenProps) {
  const {sessionId} = route.params;
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const session = DSUtils.getDrinkingSessionData(sessionId);

  const onSubmit = (
    values: FormOnyxValues<typeof ONYXKEYS.FORMS.SESSION_CAPTION_FORM>,
  ) => {
    DS.updateCaption(session, values.caption);
    Navigation.goBack();
  };

  const validate = useCallback(
    (values: FormOnyxValues<typeof ONYXKEYS.FORMS.SESSION_CAPTION_FORM>) => {
      const errors = {};
      const length = values.caption.trim().length;
      if (length > CONST.SESSION_CAPTION_CHARACTER_LIMIT) {
        ErrorUtils.addErrorMessage(
          errors,
          INPUT_IDS.CAPTION,
          translate('common.error.characterLimitExceedCounter', {
            length,
            limit: CONST.SESSION_CAPTION_CHARACTER_LIMIT,
          }),
        );
      }
      return errors;
    },
    [translate],
  );

  return (
    <ScreenWrapper
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}
      testID={SessionCaptionScreen.displayName}>
      <HeaderWithBackButton
        title={translate('sessionCaptionScreen.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <FormProvider
        style={[styles.flexGrow1, styles.ph5]}
        formID={ONYXKEYS.FORMS.SESSION_CAPTION_FORM}
        validate={validate}
        onSubmit={onSubmit}
        submitButtonText={translate('common.save')}
        enabledWhenOffline>
        <Text style={styles.mb6}>
          {translate('sessionCaptionScreen.description')}
          {isSessionPrivate(session)
            ? ` ${translate('sessionCaptionScreen.privateSession')}`
            : ''}
        </Text>
        <InputWrapper
          InputComponent={TextInput}
          inputID={INPUT_IDS.CAPTION}
          label={translate('sessionCaptionScreen.label')}
          aria-label={translate('sessionCaptionScreen.label')}
          role={CONST.ROLE.PRESENTATION}
          defaultValue={session?.caption ?? ''}
          autoGrowHeight
          maxAutoGrowHeight={variables.textInputAutoGrowMaxHeight}
          maxLength={CONST.SESSION_CAPTION_CHARACTER_LIMIT}
        />
      </FormProvider>
    </ScreenWrapper>
  );
}

SessionCaptionScreen.displayName = 'SessionCaptionScreen';
export default SessionCaptionScreen;
