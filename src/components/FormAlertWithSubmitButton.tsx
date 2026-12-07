import type {Ref} from 'react';
import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import useSafePaddingBottomStyle from '@hooks/useSafePaddingBottomStyle';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import Button from './Button';
import FormAlertWrapper from './FormAlertWrapper';
import OfflineIndicator from './OfflineIndicator';

type FormAlertWithSubmitButtonProps = {
  /** Error message to display above button */
  message?: string;

  /** Whether the button is disabled */
  isDisabled?: boolean;

  /** Whether message is in html format */
  isMessageHtml?: boolean;

  /** Styles for container element */
  containerStyles?: StyleProp<ViewStyle>;

  /** Is the button in a loading state */
  isLoading?: boolean;

  /** Callback fired when the "fix the errors" link is pressed */
  onFixTheErrorsLinkPressed?: () => void;

  /** Submit function */
  onSubmit: () => void;

  /** Should the button be enabled when offline */
  enabledWhenOffline?: boolean;

  /** Disable press on enter for submit button */
  disablePressOnEnter?: boolean;

  /** Whether the form submit action is dangerous */
  isSubmitActionDangerous?: boolean;

  /** Custom content to display in the footer after submit button */
  footerContent?: React.ReactNode;

  /** Styles for the button */
  buttonStyles?: StyleProp<ViewStyle>;

  /** Whether to show the alert text */
  isAlertVisible?: boolean;

  /** Whether to show the offline indicator directly above the submit button */
  shouldShowOfflineIndicator?: boolean;

  /** React ref being forwarded to the submit button */
  buttonRef?: Ref<View>;

  /** Text for the button */
  buttonText: string;

  /** Test ID for the button */
  buttonTestID?: string;

  /** Whether to use a smaller submit button size */
  useSmallerSubmitButtonSize?: boolean;

  /** Style for the error message for submit button */
  errorMessageStyle?: StyleProp<ViewStyle>;

  /** The priority to assign the enter key event listener to buttons. 0 is the highest priority. */
  enterKeyEventListenerPriority?: number;
};

function FormAlertWithSubmitButton({
  message = '',
  isDisabled = false,
  isMessageHtml = false,
  containerStyles,
  isLoading = false,
  onFixTheErrorsLinkPressed = () => {},
  enabledWhenOffline = false,
  disablePressOnEnter = false,
  isSubmitActionDangerous = false,
  footerContent,
  buttonRef,
  buttonStyles,
  buttonText,
  buttonTestID,
  isAlertVisible = false,
  onSubmit,
  useSmallerSubmitButtonSize = false,
  errorMessageStyle,
  enterKeyEventListenerPriority = 0,
  shouldShowOfflineIndicator = true,
}: FormAlertWithSubmitButtonProps) {
  const styles = useThemeStyles();
  const style = [!footerContent ? {} : styles.mb3, buttonStyles];
  const safePaddingBottomStyle = useSafePaddingBottomStyle();

  // Disable pressOnEnter for Android Native to avoid issues with the Samsung keyboard,
  // where pressing Enter saves the form instead of adding a new line in multiline input.
  // More details: https://github.com/Expensify/App/issues/46644
  const isAndroidNative = getPlatform() === CONST.PLATFORM.ANDROID;
  const pressOnEnter = isAndroidNative ? false : !disablePressOnEnter;

  return (
    <FormAlertWrapper
      containerStyles={[
        styles.justifyContentEnd,
        safePaddingBottomStyle,
        containerStyles,
      ]}
      isAlertVisible={isAlertVisible}
      isMessageHtml={isMessageHtml}
      message={message}
      onFixTheErrorsLinkPressed={onFixTheErrorsLinkPressed}
      errorMessageStyle={errorMessageStyle}>
      {(isOffline: boolean | undefined) => (
        <View>
          {/* Render the offline indicator directly above the submit button so the
              reading order is "you're offline" then the disabled button. It lives
              inside this bottom-anchored container, so it stays flush above the
              button. OfflineIndicator self-hides while online. */}
          {shouldShowOfflineIndicator && (
            <OfflineIndicator style={[styles.ph0, styles.mb2]} />
          )}
          {isOffline && !enabledWhenOffline ? (
            <Button
              success
              isDisabled
              text={buttonText}
              testID={buttonTestID}
              style={style}
              danger={isSubmitActionDangerous}
              medium={useSmallerSubmitButtonSize}
              large={!useSmallerSubmitButtonSize}
            />
          ) : (
            <Button
              ref={buttonRef}
              success
              pressOnEnter={pressOnEnter}
              enterKeyEventListenerPriority={enterKeyEventListenerPriority}
              text={buttonText}
              testID={buttonTestID}
              style={style}
              onPress={onSubmit}
              isDisabled={isDisabled}
              isLoading={isLoading}
              danger={isSubmitActionDangerous}
              medium={useSmallerSubmitButtonSize}
              large={!useSmallerSubmitButtonSize}
            />
          )}
          {footerContent}
        </View>
      )}
    </FormAlertWrapper>
  );
}

FormAlertWithSubmitButton.displayName = 'FormAlertWithSubmitButton';

export default FormAlertWithSubmitButton;

export type {FormAlertWithSubmitButtonProps};
