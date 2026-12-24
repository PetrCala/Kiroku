/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the account and the stored language the way app open delivers them */

/**
 * The language of onboarding's first step, against real Onyx: the device's
 * language is taken once and only when nobody chose one, and the button
 * switches to the other language.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import LanguageSwitch from '@screens/Onboarding/LanguageSwitch';
import * as App from '@userActions/App';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Locale} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@userActions/App', () => ({
  setLocale: jest.fn(),
  setLocaleByDefault: jest.fn(),
}));

let mockDeviceLocale: Locale | undefined;
jest.mock('@libs/DeviceLocale', () => ({
  getDeviceLocale: () => mockDeviceLocale,
}));

let mockPreferredLocale: Locale = 'en';
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string) => key,
    preferredLocale: mockPreferredLocale,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});

const {EN, CS_CZ} = CONST.LOCALES;
const mockedSetLocale = jest.mocked(App.setLocale);
const mockedSetLocaleByDefault = jest.mocked(App.setLocaleByDefault);

type Stored = {
  /** Whether the server's answer has arrived */
  isHydrated?: boolean;

  /** The language on the account */
  accountLocale?: Locale;

  /** The language on this device */
  deviceChoice?: Locale;
};

async function store({
  isHydrated = true,
  accountLocale,
  deviceChoice,
}: Stored = {}) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.USER_DATA_HYDRATED]: isHydrated,
      [ONYXKEYS.PREFERENCES]: {theme: 'dark', locale: accountLocale},
      [ONYXKEYS.NVP_PREFERRED_LOCALE]: deviceChoice ?? null,
    });
  });
}

async function show() {
  render(<LanguageSwitch />);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockDeviceLocale = CS_CZ;
  mockPreferredLocale = EN;
  await act(async () => {
    await Onyx.clear();
  });
});

describe('the device language', () => {
  it('is taken, once, when nobody chose one', async () => {
    await store();
    await show();
    expect(mockedSetLocaleByDefault).toHaveBeenCalledTimes(1);
    expect(mockedSetLocaleByDefault).toHaveBeenCalledWith(CS_CZ);

    // Something else in the preferences changes, and the step renders again.
    await act(async () => {
      await Onyx.merge(ONYXKEYS.PREFERENCES, {theme: 'light'});
    });
    screen.rerender(<LanguageSwitch />);
    expect(mockedSetLocaleByDefault).toHaveBeenCalledTimes(1);
  });

  it.each([EN, CS_CZ])(
    'leaves a language chosen on the account alone (%s)',
    async accountLocale => {
      await store({accountLocale});
      await show();
      expect(mockedSetLocaleByDefault).not.toHaveBeenCalled();
    },
  );

  it('leaves a language chosen on this device alone', async () => {
    await store({deviceChoice: EN});
    await show();
    expect(mockedSetLocaleByDefault).not.toHaveBeenCalled();
  });

  it('waits for the account, which may have a language of its own', async () => {
    await store({isHydrated: false});
    await show();
    expect(mockedSetLocaleByDefault).not.toHaveBeenCalled();

    await store({accountLocale: EN});
    expect(mockedSetLocaleByDefault).not.toHaveBeenCalled();
  });

  it('is taken when the account arrives without one', async () => {
    await store({isHydrated: false});
    await show();

    await store();
    expect(mockedSetLocaleByDefault).toHaveBeenCalledWith(CS_CZ);
  });

  it('is taken when the language stored before was removed in this run', async () => {
    // The app's root reads the language all along. What connects later shares
    // that connection, and Onyx then never calls the empty key loaded.
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- stands in for the app's root, which stays connected
    const connection = Onyx.connect({
      key: ONYXKEYS.NVP_PREFERRED_LOCALE,
      callback: () => {},
    });
    await store({deviceChoice: EN});
    await store();
    await show();
    expect(mockedSetLocaleByDefault).toHaveBeenCalledTimes(1);
    expect(mockedSetLocaleByDefault).toHaveBeenCalledWith(CS_CZ);
    Onyx.disconnect(connection);
  });

  it.each([
    ['is the app’s own', EN],
    ['isn’t one of the app’s', undefined],
  ])('changes nothing when it %s', async (_case, deviceLocale) => {
    mockDeviceLocale = deviceLocale;
    await store();
    await show();
    expect(mockedSetLocaleByDefault).not.toHaveBeenCalled();
  });
});

describe('the button', () => {
  it.each([
    [EN, 'Čeština', CS_CZ],
    [CS_CZ, 'English', EN],
  ])(
    'in %s names the other language in itself and switches to it',
    async (current, label, other) => {
      mockPreferredLocale = current;
      await store({accountLocale: current});
      await show();

      fireEvent.press(screen.getByText(label));

      expect(mockedSetLocale).toHaveBeenCalledTimes(1);
      expect(mockedSetLocale).toHaveBeenCalledWith(other);
    },
  );
});
