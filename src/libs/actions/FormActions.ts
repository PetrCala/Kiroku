import type {NullishDeep, OnyxValue} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import type {OnyxFormDraftKey, OnyxFormKey} from '@src/ONYXKEYS';

function clearErrors(formID: OnyxFormKey) {
  Onyx.merge(formID, {errors: null});
}

function clearErrorFields(formID: OnyxFormKey) {
  Onyx.merge(formID, {errorFields: null});
}

function setDraftValues(
  formID: OnyxFormKey,
  draftValues: NullishDeep<OnyxValue<OnyxFormDraftKey>>,
) {
  Onyx.merge(`${formID}Draft`, draftValues ?? null);
}

export {clearErrorFields, clearErrors, setDraftValues};
