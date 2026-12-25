import type {OnyxEntry} from 'react-native-onyx';
import CONFIG from '@src/CONFIG';
import type {PlusLab} from '@src/types/onyx';

/**
 * Whether this build has the Plus lab (docs/premium.md, 9.3): development, and
 * the ad-hoc builds of a pull request, which never reach a store.
 *
 * `IS_IN_PRODUCTION` alone would leave the ad-hoc ones out. It's true for every
 * release bundle, and those are the builds a phone gets.
 */
function isLabAvailable(): boolean {
  return !CONFIG.IS_IN_PRODUCTION || CONFIG.IS_IN_ADHOC;
}

/** What the tester set, or nothing in a build without the lab, whatever is stored. */
function getActiveLab(lab: OnyxEntry<PlusLab>): PlusLab | undefined {
  return isLabAvailable() ? (lab ?? undefined) : undefined;
}

/** Whether the plan is on: what the tester set, or the `KIROKU_PLUS` flag. */
function isPlanOnWith(lab: PlusLab | undefined, isFlagOn: boolean): boolean {
  return lab?.plan ? lab.plan === 'on' : isFlagOn;
}

/** The lab's level and treatments as the top layer for `resolvePlan`. */
function getLabOverride(lab: PlusLab | undefined): unknown {
  return {
    features: Object.fromEntries(
      Object.entries(lab?.treatments ?? {}).map(([feature, treatment]) => [
        feature,
        {treatment},
      ]),
    ),
    nudges: {level: lab?.level},
  };
}

export {getActiveLab, getLabOverride, isLabAvailable, isPlanOnWith};
