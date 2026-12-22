/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Submitting a bug report or feedback closes the screen, and nothing else on
 * screen changes. The alert is the only sign that it was sent.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import showAlert from '@components/Alert';
import * as FeedbackActions from '@libs/actions/Feedback';
import Navigation from '@libs/Navigation/Navigation';
import FeedbackScreen from '@screens/Settings/FeedbackScreen';
import ReportBugScreen from '@screens/Settings/ReportBugScreen';

type FormProps = {onSubmit: (values: {text: string}) => void};

const mockFormProps: {current: FormProps | null} = {current: null};

jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/Form/FormProvider', () => ({
  __esModule: true,
  default: (props: FormProps) => {
    mockFormProps.current = props;
    return null;
  },
}));
jest.mock('@components/Form/InputWrapper', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@libs/ValidationUtils', () => ({
  __esModule: true,
  getFieldRequiredErrors: () => ({}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@libs/actions/Feedback', () => ({
  __esModule: true,
  reportABug: jest.fn(),
  submitFeedback: jest.fn(),
}));

type AnyScreen = React.ComponentType<{route: unknown; navigation: unknown}>;

beforeEach(() => {
  jest.clearAllMocks();
  mockFormProps.current = null;
});

describe('the alert after a submit', () => {
  it.each([
    ['bug report', ReportBugScreen, 'reportABug', 'reportBugScreen.sent'],
    ['feedback', FeedbackScreen, 'submitFeedback', 'feedbackScreen.sent'],
  ] as const)(
    'says that the %s was sent',
    (_name, screen, action, expectedMessage) => {
      const Screen = screen as unknown as AnyScreen;
      render(<Screen route={{}} navigation={{}} />);
      expect(showAlert).not.toHaveBeenCalled();

      mockFormProps.current?.onSubmit({text: 'it broke'});

      expect(FeedbackActions[action]).toHaveBeenCalledWith('it broke');
      expect(Navigation.goBack).toHaveBeenCalledTimes(1);
      expect(showAlert).toHaveBeenCalledTimes(1);
      expect(showAlert).toHaveBeenCalledWith(expectedMessage);
    },
  );
});
