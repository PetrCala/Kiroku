/**
 * What opened the page of Kiroku Plus (docs/premium.md, 9.1), as it stands in
 * its address. For a link without one, or with a word that isn't here, the page
 * is the same.
 */
type PlusPageSource =
  | 'settings'
  | 'coin'
  | 'palettes'
  | 'custom_palette'
  | 'home_card'
  | 'feed_card'
  | 'full_screen'
  | 'limit_sheet'
  | 'lab';

export default PlusPageSource;
