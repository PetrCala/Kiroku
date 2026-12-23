/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The step counter of onboarding, with and without the usual drinks step. */
import {renderHook} from '@testing-library/react-native';
import useOnboardingStep from '@hooks/useOnboardingStep';
import type {OnboardingScreenName} from '@hooks/useOnboardingStep';
import SCREENS from '@src/SCREENS';

let mockIsEnabled = false;
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag === 'FIRST_RUN_SETUP' && mockIsEnabled,
}));

const {TERMS, DISPLAY_NAME, USUAL_DRINKS} = SCREENS.ONBOARDING;

function step(screen: OnboardingScreenName): string {
  const {currentStep, totalSteps} = renderHook(() => useOnboardingStep(screen))
    .result.current;
  return `${currentStep} of ${totalSteps}`;
}

describe('useOnboardingStep', () => {
  it('counts two steps while the flag is off', () => {
    mockIsEnabled = false;
    expect(step(TERMS)).toBe('1 of 2');
    expect(step(DISPLAY_NAME)).toBe('2 of 2');
  });

  it('counts three with it on', () => {
    mockIsEnabled = true;
    expect(step(TERMS)).toBe('1 of 3');
    expect(step(DISPLAY_NAME)).toBe('2 of 3');
    expect(step(USUAL_DRINKS)).toBe('3 of 3');
  });

  it('still places somebody whose flag goes off on the last step', () => {
    mockIsEnabled = false;
    expect(step(USUAL_DRINKS)).toBe('3 of 3');
  });

  it.each([false, true])('leads back a step at a time, flag %s', isEnabled => {
    mockIsEnabled = isEnabled;
    const previous = (screen: OnboardingScreenName) =>
      renderHook(() => useOnboardingStep(screen)).result.current.previousScreen;
    expect(previous(USUAL_DRINKS)).toBe(DISPLAY_NAME);
    expect(previous(DISPLAY_NAME)).toBe(TERMS);
    expect(previous(TERMS)).toBeUndefined();
  });
});
