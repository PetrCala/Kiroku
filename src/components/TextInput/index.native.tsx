import type {ForwardedRef} from 'react';
import React, {forwardRef} from 'react';
import useThemeStyles from '@hooks/useThemeStyles';
import BaseTextInput from './BaseTextInput';
import type {BaseTextInputProps, BaseTextInputRef} from './BaseTextInput/types';

function TextInput(
  props: BaseTextInputProps,
  ref: ForwardedRef<BaseTextInputRef>,
) {
  const styles = useThemeStyles();

  return (
    <BaseTextInput
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      // Setting autoCompleteType to new-password throws an error on Android/iOS, so fall back to password in that case
      // eslint-disable-next-line react/jsx-props-no-multi-spaces
      ref={ref}
      autoCompleteType={
        props.autoCompleteType === 'new-password'
          ? 'password'
          : props.autoCompleteType
      }
      inputStyle={[styles.baseTextInput, props.inputStyle]}
    />
  );
}

TextInput.displayName = 'TextInput';

export default forwardRef(TextInput);
