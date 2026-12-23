import type UseAndroidBackButtonHandlerCallback from './types';

/** Only Android has a hardware back button. */
function useAndroidBackButtonHandler(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the signature of index.android.ts
  _callback: UseAndroidBackButtonHandlerCallback,
) {}

export default useAndroidBackButtonHandler;
