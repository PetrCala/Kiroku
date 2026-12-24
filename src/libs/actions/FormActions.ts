import type {NullishDeep, OnyxValue} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import type {OnyxFormDraftKey, OnyxFormKey} from '@src/ONYXKEYS';

function clearErrors(formID: OnyxFormKey) {
  Onyx.merge(formID, {errors: null});
}

/** Show an error under an input, until the form is next validated. */
function setFieldError(formID: OnyxFormKey, inputID: string, message: string) {
  Onyx.merge(formID, {errorFields: {[inputID]: {[Date.now()]: message}}});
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

export {clearErrorFields, clearErrors, setDraftValues, setFieldError};
