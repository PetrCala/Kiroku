import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import Log from '@libs/Log';

/**
 * The change password form used to keep what was typed as a form draft.
 * Password fields no longer save drafts (`FormProvider`), and this clears what
 * is stored from before. No other form has ever saved a password field.
 */
export default function ClearPasswordDrafts(): Promise<void> {
  Log.info('[Migrate Onyx] ClearPasswordDrafts: clearing the stored draft');
  // `Onyx.set(key, null)` does nothing for a key that isn't in memory, and at
  // launch this one isn't. `Onyx.merge` removes it from storage either way.
  // eslint-disable-next-line rulesdir/prefer-actions-set-data
  return Onyx.merge(ONYXKEYS.FORMS.PASSWORD_FORM_DRAFT, null);
}
