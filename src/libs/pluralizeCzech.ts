/**
 * Picks the Czech form of a counted noun. Czech has three, where
 * `Str.pluralize` knows two: 1 "jednotka", 2 to 4 "jednotky", and "jednotek"
 * for zero and from 5 up. A fraction takes the middle one, whatever its size:
 * "0,5 jednotky", "14,5 jednotky".
 *
 * Use it for new strings, in place of passing the 5+ form to `Str.pluralize`.
 */
function pluralizeCzech(
  one: string,
  few: string,
  many: string,
  count: number,
): string {
  if (!Number.isInteger(count)) {
    return few;
  }
  if (count === 1) {
    return one;
  }
  return count >= 2 && count <= 4 ? few : many;
}

export default pluralizeCzech;
