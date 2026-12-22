import {addYears, isAfter, isBefore, isValid, subYears} from 'date-fns';
// eslint-disable-next-line you-dont-need-lodash-underscore/is-date
import isDate from 'lodash/isDate';
import isEmpty from 'lodash/isEmpty';
import isObject from 'lodash/isObject';
import type {
  FormInputErrors,
  FormOnyxKeys,
  FormOnyxValues,
  FormValue,
} from '@components/Form/types';
import CONST from '@src/CONST';
import type {OnyxFormKey} from '@src/ONYXKEYS';
import type {TranslationPaths} from '@src/languages/types';
import * as Localize from './Localize';
import ProfanityFilter from './ProfanityFilter';
import StringUtils from './StringUtils';

function isValidEmail(email: string): boolean {
  return CONST.REGEX.EMAIL.test(email);
}

/**
 * Validate date fields
 */
function isValidDate(date: string | Date): boolean {
  if (!date) {
    return false;
  }

  const pastDate = subYears(new Date(), 1000);
  const futureDate = addYears(new Date(), 1000);
  const testDate = new Date(date);
  return (
    isValid(testDate) &&
    isAfter(testDate, pastDate) &&
    isBefore(testDate, futureDate)
  );
}

/**
 * Validate that a password is complex enough.
 */
function isComplexPassword(password: string): boolean {
  return CONST.REGEX.COMPLEX_PASSWORD.test(password);
}

/**
 * Used to validate a value that is "required".
 * @param value - field value
 */
function isRequiredFulfilled(
  value?: FormValue | number[] | string[] | Record<string, string>, // Should be this
): boolean {
  if (!value) {
    return false;
  }
  if (typeof value === 'string') {
    return !StringUtils.isEmptyString(value);
  }

  if (isDate(value)) {
    return isValidDate(value);
  }
  if (Array.isArray(value) || isObject(value)) {
    return !isEmpty(value);
  }
  return !!value;
}

/**
 * Used to add requiredField error to the fields passed.
 * @param values - all form values
 * @param requiredFields - required fields for particular form
 */
function getFieldRequiredErrors<TFormID extends OnyxFormKey>(
  values: FormOnyxValues<TFormID>,
  requiredFields: Array<FormOnyxKeys<TFormID>>,
): FormInputErrors<TFormID> {
  const errors: FormInputErrors<TFormID> = {};

  requiredFields.forEach(fieldKey => {
    if (isRequiredFulfilled(values[fieldKey] as FormValue)) {
      return;
    }

    errors[fieldKey] = Localize.translateLocal('common.error.fieldRequired');
  });

  return errors;
}

/**
 * Checks that the provided name doesn't contain any commas or semicolons, and
 * doesn't contain objectionable language. The profanity check is a soft,
 * client-side guard for immediate inline feedback; the server is authoritative.
 */
function isValidDisplayName(name: string): boolean {
  return (
    !name.includes(',') &&
    !name.includes(';') &&
    !ProfanityFilter.containsProfanity(name)
  );
}

/** Check an email for validity and return a key for the error message
 *
 * @param email - email to check
 * @param currentEmail - current email to compare against
 *
 */
function validateEmail(
  email: string,
  currentEmail?: string | null,
): TranslationPaths | null {
  if (email.length === 0) {
    return 'emailForm.error.pleaseEnterEmail';
  }
  if (!isValidEmail(email)) {
    return 'emailForm.error.invalidEmail';
  }
  if (currentEmail && email === currentEmail) {
    return 'emailForm.error.sameEmail';
  }
  if (email.length > CONST.EMAIL_MAX_LENGTH) {
    return 'emailForm.error.emailTooLong';
  }
  return null;
}

function validatePassword(
  password: string,
  currentPassword?: string | null,
): TranslationPaths | null {
  if (password.length === 0) {
    return 'password.pleaseFillPassword';
  }
  if (!isComplexPassword(password)) {
    return 'password.requirements';
  }
  if (currentPassword && password === currentPassword) {
    return 'password.error.samePassword';
  }
  return null;
}

function validateUsername(
  username: string,
  currentUsername?: string | null,
): TranslationPaths | null {
  if (username.length === 0) {
    return 'username.error.usernameRequired';
  }
  // Check profanity before the generic character check so the dedicated
  // message wins over the broader "invalid character" one (isValidDisplayName
  // also rejects profanity, but only as a boolean without a tailored message).
  if (ProfanityFilter.containsProfanity(username)) {
    return 'personalDetails.error.containsProfanity';
  }
  if (!isValidDisplayName(username)) {
    return 'personalDetails.error.hasInvalidCharacter';
  }
  if (username.length > CONST.TITLE_CHARACTER_LIMIT) {
    return 'username.error.usernameTooLong';
  }
  if (doesContainReservedWord(username, CONST.DISPLAY_NAME.RESERVED_NAMES)) {
    return 'personalDetails.error.containsReservedWord';
  }
  if (currentUsername && username === currentUsername) {
    return 'username.error.sameUsername';
  }
  return null;
}

function isValidSessionNote(note: string): boolean {
  return note.length <= CONST.SESSION_NOTE_CHARACTER_LIMIT;
}

/**
 * Checks that a session name fits the limit and carries no objectionable
 * language. The profanity check is the same soft, client-side guard display
 * names use for immediate inline feedback; the server is authoritative.
 */
function isValidSessionName(name: string): boolean {
  return (
    name.length <= CONST.SESSION_NAME_CHARACTER_LIMIT &&
    !ProfanityFilter.containsProfanity(name)
  );
}

/**
 * Checks if the provided string includes any of the provided reserved words
 */
function doesContainReservedWord(
  value: string,
  reservedWords: typeof CONST.DISPLAY_NAME.RESERVED_NAMES,
): boolean {
  const valueToCheck = value.trim().toLowerCase();
  return reservedWords.some(reservedWord =>
    valueToCheck.includes(reservedWord.toLowerCase()),
  );
}

type ValuesType = Record<string, unknown>;

/**
 * This function is used to remove invisible characters from strings before validation and submission.
 */
function prepareValues(values: ValuesType): ValuesType {
  const trimmedStringValues: ValuesType = {};

  for (const [inputID, inputValue] of Object.entries(values)) {
    if (typeof inputValue === 'string') {
      trimmedStringValues[inputID] =
        StringUtils.removeInvisibleCharacters(inputValue);
    } else {
      trimmedStringValues[inputID] = inputValue;
    }
  }

  return trimmedStringValues;
}

/**
//  * Validates the given value if it is correct tax name.
//  */
// function isExistingTaxName(taxName: string, taxRates: TaxRates): boolean {
//   const trimmedTaxName = taxName.trim();
//   return !!Object.values(taxRates).find(
//     taxRate => taxRate.name === trimmedTaxName,
//   );
// }

export {
  isValidEmail,
  isComplexPassword,
  //   isValidAddress,
  isValidDate,
  isRequiredFulfilled,
  getFieldRequiredErrors,
  //   isNumericWithSpecialChars,
  isValidSessionName,
  isValidSessionNote,
  isValidDisplayName,
  doesContainReservedWord,
  prepareValues,
  validateEmail,
  validatePassword,
  validateUsername,
};
