import CONST from '@src/CONST';
import Clipboard from '@react-native-clipboard/clipboard';
import showAlert from '@components/Alert';
import * as Localize from './Localize';

/**
 * Clean a string to be used as a key for the Firebase Realtime Database.
 *
 * The function will:
 * 1.Replace any sequence of characters in the 'invalidChars' array or whitespace with a single underscore.
 * 2. Remove any white space from the string.
 * 3. Remove any diacritics.
 * 3. If the string is empty, an underscore will be returned
 *
 * This ensures that for any given input string, the cleaned result is consistent,
 * enabling it to be reliably used as a key in the database.
 *
 * @param rawStr - The raw input string to be cleaned.
 * @returns The cleaned string.
 *
 * @example
 * const rawNickname = "John.Doe #1 č ";
 * const key = cleanStringForFirebaseKey(rawNickname);
 * console.log(key);  // Outputs: "john_doe_1_c"
 */
function cleanStringForFirebaseKey(rawStr: string): string {
  // Trim spaces and normalize the string to its canonical decomposed form.
  const normalizedStr = rawStr.trim().normalize('NFD');

  // Remove diacritical marks and replace invalid characters or whitespace with an underscore.
  const intermediateStr = normalizedStr
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/-/g, '_') // No dashes
    .split('')
    .map(char =>
      CONST.INVALID_CHARS.includes(char as '.' | '#' | '$' | '[' | ']') ||
      char.trim() === ''
        ? '_'
        : char,
    )
    .join('');

  // Replace any sequence of underscores and/or whitespaces with a single underscore and convert to lowercase.
  const cleanedStr = intermediateStr.replace(/[_\s]+/g, '_').toLowerCase();

  // If the cleaned string is empty or just "_", return "_". Otherwise, remove trailing underscores.
  return cleanedStr === '' || cleanedStr === '_'
    ? '_'
    : cleanedStr.replace(/_+$/, '');
}

/** Determine whether a number should be pluralized. */
function shouldUsePlural(input: number): boolean {
  return input !== 1;
}

/** If a string is equal to 00:00, return a dash. Otherwise return the string. */
function nonMidnightString(string: string): string {
  return string === '00:00' ? '-' : string;
}

/**
 * Copy a text to a clipboard
 *
 * @param text - The text to be copied to the clipboard
 * @param alert - If true, an alert will be shown to the user
 * @param successTitle - The title of the success alert
 * @param successText - The text of the success alert
 * */
const copyToClipboard = (
  text: string,
  alert?: boolean,
  successTitle?: string,
  successText?: string,
) => {
  const title = successTitle ?? Localize.translateLocal('common.success');
  const message =
    successText ?? Localize.translateLocal('common.copiedToClipboard');

  Clipboard.setString(text);
  if (alert) {
    showAlert(title, message);
  }
};

function UCFirst(str: string) {
  return str.substr(0, 1).toUpperCase() + str.substr(1);
}

export {
  UCFirst,
  cleanStringForFirebaseKey,
  copyToClipboard,
  nonMidnightString,
  shouldUsePlural,
};
