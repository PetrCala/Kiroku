import type {ServingPadKey} from '@libs/ServingInput';

type UseServingPadKeyboard = (handlers: {
  /** Called with the pad key a key of the keyboard stands for */
  onKey: (key: ServingPadKey) => void;

  /** Called when the keyboard closes the pad */
  onDone: () => void;
}) => void;

export default UseServingPadKeyboard;
