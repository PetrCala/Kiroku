import CONST from '@src/CONST';

/**
 *  Check if the string would be empty if all invisible characters were removed.
 */
function isEmptyString(value: string): boolean {
  // Replace valid surrogate pairs (emoji) with a visible placeholder before stripping invisible
  // characters. Babel's transform-unicode-property-regex removes the `u` flag from /[\p{C}]/gu,
  // causing it to match the individual UTF-16 surrogate code units that make up emoji, which
  // would incorrectly strip them. By protecting valid pairs first, lone surrogates (invisible)
  // are still removed while emoji are preserved.
  const withEmojiProtected = value.replace(
    /[\uD800-\uDBFF][\uDC00-\uDFFF]/g,
    'X',
  );

  // \p{C} matches all 'Other' characters
  // \p{Z} matches all separators (spaces etc.)
  // Source: http://www.unicode.org/reports/tr18/#General_Category_Property
  let transformed = withEmojiProtected.replace(
    CONST.REGEX.INVISIBLE_CHARACTERS_GROUPS,
    '',
  );

  // Remove other invisible characters that are not in the above unicode categories
  transformed = transformed.replace(CONST.REGEX.OTHER_INVISIBLE_CHARACTERS, '');

  // Check if after removing invisible characters the string is empty
  return transformed === '';
}

/**
 *  Remove invisible characters from a string except for spaces and format characters for emoji, and trim it.
 */
function removeInvisibleCharacters(value: string): string {
  let result = value;

  // Remove spaces:
  // - \u200B: zero-width space
  // - \u2060: word joiner
  result = result.replace(/[\u200B\u2060]/g, '');

  // The control unicode (Cc) regex removes all newlines,
  // so we first split the string by newline and rejoin it afterward to retain the original line breaks.
  result = result
    .split('\n')
    .map(part =>
      part
        // Remove lone surrogates (Cs) but keep the pairs, which is what emoji are made of. This can't be a
        // \p{Cs} in the regex below: the iOS and Android builds compile the `u` flag away, and \p{Cs} then
        // matches both halves of every emoji.
        .replace(/([\uD800-\uDBFF][\uDC00-\uDFFF])|[\uD800-\uDFFF]/g, '$1')
        // Remove all other characters from the 'Other' (C) category except for format characters (Cf)
        // because some of them are used for emojis
        .replace(/[\p{Cc}\p{Co}\p{Cn}]/gu, ''),
    )
    .join('\n');

  // Remove characters from the (Cf) category that are not used for emojis
  result = result.replace(/[\u200E-\u200F]/g, '');

  // Remove all characters from the 'Separator' (Z) category except for Space Separator (Zs)
  result = result.replace(/[\p{Zl}\p{Zp}]/gu, '');

  // If the result consist of only invisible characters, return an empty string
  if (isEmptyString(result)) {
    return '';
  }

  return result.trim();
}

export default {
  isEmptyString,
  removeInvisibleCharacters,
};
