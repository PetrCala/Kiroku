import type Alert from './types';

/**
 * Web version of React Native's `Alert.alert`, which react-native-web leaves
 * empty.
 *
 * With no choice to make (no buttons, or one) it shows `window.alert`.
 * Otherwise it shows `window.confirm`: "Cancel" presses the `cancel` button (the
 * first one if none is styled so) and "OK" presses the first of the rest. A
 * browser dialog has only those two answers, so a third button is unreachable.
 */
const alert: Alert = (title, description, buttons) => {
  const message = [title, description].filter(Boolean).join('\n');

  if (!buttons || buttons.length < 2) {
    window.alert(message);
    buttons?.[0]?.onPress?.();
    return;
  }

  const cancelButton =
    buttons.find(({style}) => style === 'cancel') ?? buttons[0];

  if (window.confirm(message)) {
    buttons.find(button => button !== cancelButton)?.onPress?.();
  } else {
    cancelButton.onPress?.();
  }
};

export default alert;
