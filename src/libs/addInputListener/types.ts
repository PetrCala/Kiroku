/**
 * Calls `callback` when the user does something with the app without touching
 * it: a key, the mouse wheel, Android's back button. It only hears of it.
 * Whatever it's for still gets it.
 *
 * @returns Call it to stop
 */
type AddInputListener = (callback: () => void) => () => void;

export default AddInputListener;
