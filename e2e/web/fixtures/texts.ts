/**
 * The English texts of Kiroku Plus, read from the app's own language file, so
 * that a reworded line doesn't fail a spec. Only what the specs look for is
 * typed here. The file comes in through `require`: a plain import would pull the
 * app's types into this folder's own typecheck.
 */

type PlusTexts = {
  coinAccessibilityLabel: string;
  appStore: string;
  page: {
    title: string;
    perMonth: string;
    renewal: (params: {store: string}) => string;
    restore: string;
    pending: string;
    purchaseError: string;
  };
  member: {title: string; manage: string};
  settings: {text: string; renews: (params: {date: string}) => string};
  ads: {label: string; coin: {title: string}};
  limits: {crews: {title: (params: {count: number}) => string}};
  palettes: {suitsYou: (params: {name: string}) => string};
};

type CommonTexts = {
  close: string;
  subscriptionTerms: string;
  termsOfService: string;
  privacyPolicy: string;
};

type Texts = {plus: PlusTexts; common: CommonTexts};

const texts = (require('../../../src/languages/en') as {default: Texts})
  .default;

export default texts;
