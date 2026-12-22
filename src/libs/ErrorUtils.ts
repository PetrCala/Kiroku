import showAlert from '@components/Alert';
import type {OnyxEntry} from 'react-native-onyx';
import type {TranslationPaths} from '@src/languages/types';
import type {Errors} from '@src/types/onyx/OnyxCommon';
import type {ErrorKey} from '@src/ERRORS';
import ERRORS from '@src/ERRORS';
import Log from './Log';
import AppError from './Errors/AppError';
import ERROR_MAPPING from './Errors/ERROR_MAPPING';
import DateUtils from './DateUtils';
import * as Utils from './Utils';
import * as Localize from './Localize';

/** Search an error object for a known error key. If any is found, return it, otherwise return an unknown key. */
function extractErrorKeyFromError(error: unknown): ErrorKey {
  if (error instanceof Error) {
    const iteratedErrors = Utils.iterateNestedObject<ErrorKey>(ERRORS);
    const errorKeys = iteratedErrors.map(obj => obj.value);
    const errorMessage = error instanceof Error ? error.message : '';
    for (const errorKey of errorKeys) {
      if (errorMessage.includes(errorKey)) {
        return errorKey;
      }
    }
  }
  return ERRORS.UNKNOWN;
}

/**
 * Transforms an unknown error into a typed AppError object with a title and message.
 *
 * @param error - The unknown error object to be processed.
 * @returns An AppError instance representing the provided error.
 */
function getAppError(errorKey?: ErrorKey, error?: unknown): AppError {
  const key = errorKey ?? extractErrorKeyFromError(error);
  const mappingValue = ERROR_MAPPING[key];

  const titlePath = `${mappingValue}.title` as TranslationPaths;
  const messagePath = `${mappingValue}.message` as TranslationPaths;

  let title: string;
  let message: string;

  try {
    // There is a chance the path is malformed, in which case we want to assign a default message
    title = Localize.translateLocal(titlePath);
    message = Localize.translateLocal(messagePath);
  } catch (err: unknown) {
    title = Localize.translateLocal('errors.unknown.title');
    message = Localize.translateLocal('errors.unknown.message');
  }

  return new AppError(message, title, key);
}

/**
 * Raise an alert message from an error key. If the error key is not provided, try searching for the known error key in the error message, and extract the error key from there, if found.
 *
 * @param errorKey The error key
 * @param error The error (unknown type)
 */
function raiseAlert(errorKey?: ErrorKey, error?: unknown): void {
  const appError = getAppError(errorKey, error);
  showAlert(appError.title, appError.message);
}

/**
 * Raise an alert safely in the application.
 *
 * @param errorKey The key of the error to raise
 * @param error The error to raise the app error from
 */
function raiseAppError(errorKey?: ErrorKey, error?: unknown): void {
  // Show a controlled message to the user first
  raiseAlert(errorKey, error);

  if (error) {
    const errorMessage = error instanceof Error ? error.message : '';
    Log.warn(errorMessage);
  }
}

/**
 * Creates an error object with a timestamp (in microseconds) as the key and the translated error message as the value.
 * @param error - The translation key for the error message.
 */
function getMicroSecondOnyxErrorWithTranslationKey(
  error: TranslationPaths,
  errorKey?: number,
): Errors {
  return {
    [errorKey ?? DateUtils.getMicroseconds()]: Localize.translateLocal(error),
  };
}

// We can assume that if error is a string, it has already been translated because it is server error
function getErrorMessageWithTranslationData(error: string | null): string {
  return error ?? '';
}

type OnyxDataWithErrors = {
  errors?: Errors | null;
};

function getLatestErrorMessage<TOnyxData extends OnyxDataWithErrors>(
  onyxData: OnyxEntry<TOnyxData> | null,
): string {
  const errors = onyxData?.errors ?? {};

  if (Object.keys(errors).length === 0) {
    return '';
  }

  const key = Object.keys(errors).sort().reverse()[0];
  return getErrorMessageWithTranslationData(errors[key] ?? '');
}

/**
 * Method used to generate error message for given inputID
 * @param errors - An object containing current errors in the form
 * @param message - Message to assign to the inputID errors
 */
function addErrorMessage(
  errors: Errors,
  inputID?: string | null,
  message?: string | null,
) {
  if (!message || !inputID) {
    return;
  }

  const errorList = errors;
  const error = errorList[inputID];

  if (!error) {
    errorList[inputID] = message;
  } else if (typeof error === 'string') {
    errorList[inputID] = `${error}\n${message}`;
  }
}

export {
  getAppError,
  addErrorMessage,
  getErrorMessageWithTranslationData,
  getLatestErrorMessage,
  getMicroSecondOnyxErrorWithTranslationKey,
  raiseAlert,
  raiseAppError,
};

export type {OnyxDataWithErrors};
