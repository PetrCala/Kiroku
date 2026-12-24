import type {RefObject} from 'react';
import type {View} from 'react-native';
import type {ServingPadKey} from '@libs/ServingInput';

type UseServingPadKeyboard = (pad: {
  /** The pad itself, to tell the dialog it is in from one on top of it */
  padRef: RefObject<View | null>;

  /** Called with the pad key a key of the keyboard stands for */
  onKey: (key: ServingPadKey) => void;

  /** Called when the keyboard closes the pad */
  onDone: () => void;
}) => void;

export default UseServingPadKeyboard;
