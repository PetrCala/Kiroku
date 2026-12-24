import type {OnboardingModalNavigatorParamList} from '@libs/Navigation/types';
import SCREENS from '@src/SCREENS';
import useFeatureFlag from './useFeatureFlag';

type OnboardingScreenName = keyof OnboardingModalNavigatorParamList;

type OnboardingStep = {
  /** 1-based position of the screen in the flow */
  currentStep: number;

  /** How many steps the flow has */
  totalSteps: number;

  /** The screen of the step before, where back leads. The first step has none. */
  previousScreen: OnboardingScreenName | undefined;
};

/** The steps of onboarding, in order. */
const ONBOARDING_STEPS: readonly OnboardingScreenName[] = [
  SCREENS.ONBOARDING.TERMS,
  SCREENS.ONBOARDING.DISPLAY_NAME,
  SCREENS.ONBOARDING.USUAL_DRINKS,
];

/**
 * Where a screen sits in the onboarding flow. The usual drinks step counts only
 * with `FIRST_RUN_SETUP` on, and while somebody is on it: a flag turned off
 * under them doesn't leave them on step 0.
 */
function useOnboardingStep(screen: OnboardingScreenName): OnboardingStep {
  const isFirstRunSetupEnabled = useFeatureFlag('FIRST_RUN_SETUP');
  const steps = ONBOARDING_STEPS.filter(
    step =>
      step !== SCREENS.ONBOARDING.USUAL_DRINKS ||
      isFirstRunSetupEnabled ||
      step === screen,
  );
  const index = steps.indexOf(screen);
  return {
    currentStep: index + 1,
    totalSteps: steps.length,
    previousScreen: index > 0 ? steps.at(index - 1) : undefined,
  };
}

export default useOnboardingStep;
export type {OnboardingScreenName, OnboardingStep};
