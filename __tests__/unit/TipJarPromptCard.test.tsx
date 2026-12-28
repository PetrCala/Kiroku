/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The tip jar's card on Home gives its place to Kiroku Plus while that's on. */
import {render} from '@testing-library/react-native';
import React from 'react';
import TipJarPromptCard from '@components/TipJarPromptCard';

let mockIsPlanOn = false;
jest.mock('@hooks/useIsPlusPlanOn', () => ({
  __esModule: true,
  default: () => mockIsPlanOn,
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
  useOnyx: () => [undefined, {status: 'loaded'}],
}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@userActions/TipJarPrompt', () => ({
  recordFirstOpen: jest.fn(),
  consumeMoment: jest.fn(() => false),
}));
jest.mock('@libs/TipJarPromptUtils', () => ({
  canOpenTipJarPrompt: () => true,
  shouldShowTipJarPrompt: () => true,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: () => null,
}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: unknown}>('react-native');
  return {__esModule: true, default: Text};
});

describe('TipJarPromptCard', () => {
  it('asks as before while the plan is off', () => {
    mockIsPlanOn = false;
    const {queryByText} = render(<TipJarPromptCard />);
    expect(queryByText('supporter.tipJarPrompt.title')).not.toBeNull();
  });

  it('is silent while the plan is on', () => {
    mockIsPlanOn = true;
    const {toJSON} = render(<TipJarPromptCard />);
    expect(toJSON()).toBeNull();
  });
});
