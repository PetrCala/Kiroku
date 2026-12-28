import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {PlusAdId} from '@libs/Plus/plan';
import type {ResolvedPlan} from '@libs/Plus/resolvePlan';

type PlusAdTexts = {
  title: string;
  text: string;
  button: string;
};

/**
 * What an ad says (docs/premium.md, 4.4). The numbers in it are the plan's own,
 * so an ad never promises what the plan doesn't give today.
 */
function getPlusAdTexts(
  id: PlusAdId,
  plan: ResolvedPlan,
  translate: LocaleContextProps['translate'],
): PlusAdTexts {
  const {OWN_CREWS, SESSION_PHOTOS} = plan.features;
  switch (id) {
    case 'ad_free':
      return {
        title: translate('plus.ads.adFree.title'),
        text: translate('plus.ads.adFree.text'),
        button: translate('plus.ads.adFree.button'),
      };
    case 'palette':
      return {
        title: translate('plus.ads.palette.title'),
        text: translate('plus.ads.palette.text'),
        button: translate('plus.ads.palette.button'),
      };
    case 'spritz':
      return {
        title: translate('plus.ads.spritz.title'),
        text: translate('plus.ads.spritz.text'),
        button: translate('plus.ads.spritz.button'),
      };
    case 'coin':
      return {
        title: translate('plus.ads.coin.title'),
        text: translate('plus.ads.coin.text'),
        button: translate('plus.ads.coin.button'),
      };
    case 'crews':
      return {
        title: translate('plus.ads.crews.title'),
        text: translate('plus.ads.crews.text', {count: OWN_CREWS.plus}),
        button: translate('plus.ads.crews.button'),
      };
    case 'photos':
      return {
        title: translate('plus.ads.photos.title', {count: SESSION_PHOTOS.free}),
        text: translate('plus.ads.photos.text', {count: SESSION_PHOTOS.plus}),
        button: translate('plus.ads.photos.button'),
      };
    default:
      return id satisfies never;
  }
}

export default getPlusAdTexts;
export type {PlusAdTexts};
