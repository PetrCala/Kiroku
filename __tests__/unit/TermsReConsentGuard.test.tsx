/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/** When the terms have to be accepted again, and that the prompt goes by it. */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import {ConfigProvider} from '@context/global/ConfigContext';
import useTermsReConsent from '@hooks/useTermsReConsent';
import TermsReConsentGuard from '@libs/Navigation/guards/TermsReConsentGuard';
import ONYXKEYS from '@src/ONYXKEYS';

type MockReactNative = {
  Text: React.ComponentType<{children?: React.ReactNode}>;
};

const mockAuth = {currentUser: {uid: 'account-a'} as {uid: string} | null};
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/SafeAreaConsumer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (insets: Record<string, unknown>) => React.ReactNode;
  }) => children({}),
}));
jest.mock('@components/TermsScreenContent', () => {
  const {Text} = jest.requireActual<MockReactNative>('react-native');
  return {__esModule: true, default: () => <Text>the terms</Text>};
});
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@userActions/Onboarding', () => ({acceptTerms: jest.fn()}));

const ME = 'account-a';

const getMe = (overrides: Record<string, unknown> = {}) => ({
  [ME]: {
    profile: {display_name: 'Me', username_chosen: true},
    onboarding: {completed_at: 1},
    agreed_to_terms_at: 50,
    ...overrides,
  },
});

let state: ReturnType<typeof useTermsReConsent> | undefined;
function Probe() {
  const current = useTermsReConsent();
  React.useEffect(() => {
    state = current;
  });
  return null;
}

async function show(): Promise<void> {
  render(
    <OnyxProvider>
      <ConfigProvider>
        <TermsReConsentGuard />
        <Probe />
      </ConfigProvider>
    </OnyxProvider>,
  );
  await act(async () => {
    await new Promise(resolve => {
      setTimeout(resolve, 20);
    });
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockAuth.currentUser = {uid: ME};
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {terms_last_updated: 100},
    [ONYXKEYS.IS_LOADING_APP]: false,
    [ONYXKEYS.USER_DATA_LIST]: getMe(),
  });
});

it('asks when the terms are newer than what they accepted', async () => {
  await show();
  expect(state).toEqual({isReady: true, shouldPrompt: true});
  expect(screen.getByText('the terms')).toBeTruthy();
});

it.each<[string, Record<string, unknown>]>([
  ['once they have accepted them', {agreed_to_terms_at: 100}],
  [
    'before onboarding is done, which has them itself',
    {profile: {display_name: 'Me', username_chosen: false}},
  ],
])('does not ask %s', async (_name, overrides) => {
  await Onyx.merge(ONYXKEYS.USER_DATA_LIST, getMe(overrides));
  await show();
  expect(state).toEqual({isReady: true, shouldPrompt: false});
  expect(screen.queryByText('the terms')).toBeNull();
});

it.each<[string, () => unknown]>([
  ['the app is still loading', () => Onyx.set(ONYXKEYS.IS_LOADING_APP, true)],
  ['there is no record yet', () => Onyx.set(ONYXKEYS.USER_DATA_LIST, null)],
  [
    'nobody is signed in',
    () => {
      mockAuth.currentUser = null;
    },
  ],
])('does not know while %s', async (_name, arrange) => {
  await arrange();
  await show();
  expect(state).toEqual({isReady: false, shouldPrompt: false});
  expect(screen.queryByText('the terms')).toBeNull();
});
