/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The Plus lab (docs/premium.md, 9.3): a control stores what it says, `As it
 * really is` takes it back, and a production build has no way in.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import PlusLabRow from '@screens/Settings/Plus/PlusLabRow';
import PlusLabScreen from '@screens/Settings/Plus/PlusLabScreen';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusLab} from '@src/types/onyx';

jest.mock('@src/CONFIG', () => {
  const actual = jest.requireActual<{default: Record<string, unknown>}>(
    '@src/CONFIG',
  );
  return {
    __esModule: true,
    default: {...actual.default, IS_IN_PRODUCTION: false, IS_IN_ADHOC: false},
  };
});
const mockConfig = CONFIG as {IS_IN_PRODUCTION: boolean};
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({preferredLocale: 'en', translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));

function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/MenuItem', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({title}: {title: string}) => <Text>{title}</Text>,
  };
});
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: unknown}>('react-native').Text,
}));
jest.mock('@components/Button', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      accessibilityLabel,
      onPress,
    }: {
      text: string;
      accessibilityLabel?: string;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityLabel={accessibilityLabel ?? text}
        onPress={onPress}
      />
    ),
  };
});

let stored: PlusLab | undefined;

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- the test checks what's stored
  Onyx.connect({
    key: ONYXKEYS.PLUS_LAB,
    callback: value => {
      stored = value ?? undefined;
    },
  });
});

beforeEach(async () => {
  mockConfig.IS_IN_PRODUCTION = false;
  await act(async () => {
    await Onyx.clear();
  });
});

it('stores what is chosen, and takes it back', async () => {
  render(<PlusLabScreen />);
  await press('The plan: On');
  await press('Who I am: Payment failed');
  await press('The day: +7');
  await press('CUSTOM_PALETTE, now locked: free');
  expect(stored).toMatchObject({
    plan: 'on',
    identity: 'grace_period',
    dayOffset: 7,
    treatments: {CUSTOM_PALETTE: 'free'},
  });

  await press('Who I am: As it really is');
  expect(stored?.identity).toBeUndefined();

  await press('Everything as it really is');
  expect(stored).toBeUndefined();
});

it('has more to say about the pretend store once it is on', async () => {
  render(<PlusLabScreen />);
  expect(screen.queryByLabelText('How a purchase ends: Cancelled')).toBeNull();
  await press('The pretend store: On');
  await press('How a purchase ends: Cancelled');
  await press('Free days at the start: 14');
  expect(stored?.store).toMatchObject({
    isOn: true,
    outcome: 'cancelled',
    trialDays: 14,
  });
});

it('asks for an ad on Home', async () => {
  render(<PlusLabScreen />);
  await press('Show on Home now: Full screen: palette');
  expect(stored?.nudge).toMatchObject({surface: 'FULL_SCREEN', ad: 'palette'});
});

it('has no row in production', () => {
  const {rerender} = render(<PlusLabRow />);
  expect(screen.getByText('Plus lab')).toBeTruthy();
  mockConfig.IS_IN_PRODUCTION = true;
  rerender(<PlusLabRow key="production" />);
  expect(screen.toJSON()).toBeNull();
});
