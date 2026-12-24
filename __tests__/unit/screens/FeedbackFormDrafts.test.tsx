/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way a refused write leaves it */

/**
 * A refused feedback or bug report is put back in the draft of its form
 * (`RefusedAccountWrites.test.ts`). These forms have to open with it, also
 * right after a launch, when Onyx still has to read it from storage.
 *
 * Runs the real form and Onyx. The text input and what surrounds the form are
 * stubbed.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import OnyxCache from 'react-native-onyx/dist/OnyxCache';
import FeedbackScreen from '@screens/Settings/FeedbackScreen';
import ReportBugScreen from '@screens/Settings/ReportBugScreen';
import ONYXKEYS from '@src/ONYXKEYS';

type MockReactNative = {
  Text: React.ComponentType<{children: React.ReactNode}>;
  TextInput: React.ComponentType<Record<string, unknown>>;
};

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: () => {}}));

jest.mock('@components/TextInput', () => {
  const RN = jest.requireActual<MockReactNative>('react-native');
  return {
    __esModule: true,
    default: ({
      value,
      onInputChange,
    }: {
      value: string;
      onInputChange: (value: string) => void;
    }) => (
      <RN.TextInput testID="text" value={value} onChangeText={onInputChange} />
    ),
  };
});

// Function declarations, because the mocks are hoisted above everything else.
function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
jest.mock('@components/Alert', () => mockNothing());
jest.mock('@components/Form/FormWrapper', () => mockChildren());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/Text', () => mockNothing());
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@libs/actions/Feedback', () => ({
  reportABug: jest.fn(),
  submitFeedback: jest.fn(),
}));

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

function text(): unknown {
  return (screen.getByTestId('text').props as {value?: unknown}).value;
}

async function open(screenToOpen: unknown) {
  // Neither screen reads its navigation props.
  const Screen = screenToOpen as React.ComponentType;
  render(<Screen />);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
  await settle();
});

describe.each([
  ['feedback', FeedbackScreen, ONYXKEYS.FORMS.FEEDBACK_FORM_DRAFT],
  ['bug report', ReportBugScreen, ONYXKEYS.FORMS.REPORT_BUG_FORM_DRAFT],
] as const)('the %s form', (_, screenToOpen, draftKey) => {
  it('opens empty without a draft', async () => {
    await open(screenToOpen);

    expect(text()).toBe('');
  });

  it('opens with its draft', async () => {
    await Onyx.merge(draftKey, {text: 'it broke'});
    await open(screenToOpen);

    expect(text()).toBe('it broke');
  });

  it('opens with a draft that is still to be read from storage', async () => {
    await Onyx.merge(draftKey, {text: 'it broke'});
    OnyxCache.drop(draftKey);
    await open(screenToOpen);

    expect(text()).toBe('it broke');
  });

  it('keeps what the user changed in it, and an emptied one stays empty', async () => {
    await Onyx.merge(draftKey, {text: 'it broke'});
    await open(screenToOpen);
    fireEvent.changeText(screen.getByTestId('text'), '');
    await settle();
    screen.unmount();
    await open(screenToOpen);

    expect(text()).toBe('');
  });
});
