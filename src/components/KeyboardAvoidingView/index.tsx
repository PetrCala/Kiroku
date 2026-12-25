/*
 * Only a plain view: on web the browser makes room for the keyboard. iOS and
 * Android have files of their own.
 */
import React from 'react';
import {View} from 'react-native';
import type {KeyboardAvoidingViewProps} from './types';

function KeyboardAvoidingView(props: KeyboardAvoidingViewProps) {
  const {
    behavior,
    contentContainerStyle,
    enabled,
    keyboardVerticalOffset,
    ...rest
  } = props;
  return (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <View {...rest} />
  );
}

KeyboardAvoidingView.displayName = 'KeyboardAvoidingView';

export default KeyboardAvoidingView;
