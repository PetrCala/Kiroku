import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {ResolvedPlan} from '@libs/Plus/resolvePlan';

/** What the sheet can be about: whatever stops somebody who tapped it. */
type PlusSheetFeature =
  'OWN_CREWS' | 'SESSION_PHOTOS' | 'CUSTOM_PALETTE' | 'SHARED_SESSION_PEOPLE';

type PlusLimitTexts = {title: string; text: string};

type PlusLimitTextOptions = {
  /** How many there can be without Plus, as whoever refused it counts */
  limit: number;

  plan: ResolvedPlan;

  /** Whether they've mixed a palette already, which stays theirs */
  hasOwnPalette: boolean;
};

/** Which limit was reached, and what Plus does about it. True for any number. */
function getPlusLimitTexts(
  feature: PlusSheetFeature,
  {limit, plan, hasOwnPalette}: PlusLimitTextOptions,
  translate: LocaleContextProps['translate'],
): PlusLimitTexts {
  const {OWN_CREWS, SESSION_PHOTOS, SHARED_SESSION_PEOPLE} = plan.features;
  switch (feature) {
    case 'OWN_CREWS':
      return {
        title:
          limit > 0
            ? translate('plus.limits.crews.title', {count: limit})
            : translate('plus.limits.crews.lockedTitle'),
        text: translate('plus.limits.crews.text', {count: OWN_CREWS.plus}),
      };
    case 'SESSION_PHOTOS':
      return {
        title: translate('plus.limits.photos.title', {count: limit}),
        text: translate('plus.limits.photos.text', {
          count: SESSION_PHOTOS.plus,
        }),
      };
    case 'CUSTOM_PALETTE': {
      const text = translate('plus.limits.customPalette.text');
      return {
        title: translate('plus.limits.customPalette.title'),
        text: hasOwnPalette
          ? `${text} ${translate('plus.limits.customPalette.keepsOwn')}`
          : text,
      };
    }
    case 'SHARED_SESSION_PEOPLE':
      return {
        title: translate('plus.limits.people.title', {count: limit}),
        text: translate('plus.limits.people.text', {
          count: SHARED_SESSION_PEOPLE.plus,
        }),
      };
    default:
      return feature satisfies never;
  }
}

export default getPlusLimitTexts;
export type {PlusLimitTexts, PlusSheetFeature};
