/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open and the lab deliver it */

/**
 * The page of Kiroku Plus (docs/premium.md, 9.1) in all its states, with the
 * real plan, the real English texts and real Onyx. Only the store is made up.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import getPlatform from '@libs/getPlatform';
import type {PlusOffering} from '@libs/Plus/store';
import PlusScreen from '@screens/Settings/Plus/PlusScreen';
import CONST from '@src/CONST';
import en from '@src/languages/en';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {PlusLab, PlusRecord} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// Asked for while the app's modules load, so it needs an answer from the start.
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));
const mockGetPlatform = jest.mocked(getPlatform);

const mockStore = {
  fetchPlusOffering: jest.fn(),
  purchasePlus: jest.fn(),
  restorePlus: jest.fn(),
  openManagePlus: jest.fn(),
};
jest.mock('@userActions/Subscriptions', () => ({
  fetchPlusOffering: () => mockStore.fetchPlusOffering() as unknown,
  purchasePlus: () => mockStore.purchasePlus() as unknown,
  restorePlus: () => mockStore.restorePlus() as unknown,
  openManagePlus: (store: string) => mockStore.openManagePlus(store) as unknown,
}));

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    goBack: (route?: string) => mockGoBack(route) as unknown,
    navigate: (route?: string) => mockNavigate(route) as unknown,
  },
}));

const mockFlags = {groups: true, shared: true};
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockFlags.groups,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockFlags.shared,
}));

// The real texts, so a test reads like the screen.
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => {
    const {translate} = jest.requireActual<{
      translate: (locale: string, key: string, params?: unknown) => string;
    }>('@libs/Localize');
    return {
      preferredLocale: 'en',
      translate: (key: string, params?: unknown) =>
        translate('en', key, params),
    };
  },
}));

const mockAnyStyle = () => new Proxy({}, {get: () => () => ({})});
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => mockAnyStyle(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 393, windowHeight: 852}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/FullscreenLoadingIndicator', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {
    __esModule: true,
    default: () => <Text />,
  };
});
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Plus/PlusHero', () => mockNothing());
jest.mock('@components/Plus/PlusPerkIcon', () => mockNothing());
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: jest.requireActual<{Pressable: unknown}>(
    'react-native',
  ).Pressable,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: unknown}>('react-native').Text,
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      isLoading,
      isDisabled,
    }: {
      text: string;
      onPress?: () => void;
      isLoading?: boolean;
      isDisabled?: boolean;
    }) => (
      <Pressable
        accessibilityLabel={text}
        role="button"
        disabled={!!isLoading || !!isDisabled}
        onPress={onPress}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});

const DAY = 24 * 60 * 60 * 1000;
const ME = 'account-a';
const NOW = new Date('2026-12-25T12:00:00').getTime();
const page = en.plus.page;
const member = en.plus.member;

const monthly: PlusOffering = {
  price: '79 Kč',
  period: {unit: 'month', count: 1},
};
const record: PlusRecord = {
  status: 'active',
  since: NOW - 40 * DAY,
  expires_at: NOW + 14 * DAY,
  will_renew: true,
  store: 'APP_STORE',
  updated_at: NOW,
};

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await Promise.resolve();
    }
    await new Promise<void>(resolve => {
      jest.requireActual<typeof globalThis>('timers').setImmediate(resolve);
    });
  });
}

type Setup = {
  lab?: PlusLab;
  plus?: Partial<PlusRecord>;
  isLoaded?: boolean;
};

async function open({lab = {plan: 'on'}, plus, isLoaded = true}: Setup = {}) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.PLUS_LAB]: lab,
      [ONYXKEYS.USER_DATA_HYDRATED]: isLoaded,
      [ONYXKEYS.USER_PRIVATE_DATA]: plus ? {plus: {...record, ...plus}} : {},
    });
  });
  render(<PlusScreen />);
  await settle();
}

const perkTitles = () =>
  screen
    .queryAllByTestId(/^plus-perk-/)
    .map(({props}: {props: {testID?: string}}) =>
      props.testID?.replace('plus-perk-', ''),
    );

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockGetPlatform.mockReturnValue(CONST.PLATFORM.IOS);
  mockFlags.groups = true;
  mockFlags.shared = true;
  mockStore.fetchPlusOffering.mockReset().mockResolvedValue(monthly);
  mockStore.purchasePlus.mockReset().mockResolvedValue('success');
  mockStore.restorePlus.mockReset().mockResolvedValue('success');
  mockStore.openManagePlus.mockReset().mockResolvedValue(true);
  mockGoBack.mockReset();
  mockNavigate.mockReset();
  await act(async () => {
    await Onyx.clear();
    FeatureFlags.setAccountID(ME);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('for somebody without Plus', () => {
  it('says the price, what the store will do, and offers one button', async () => {
    await open();

    expect(screen.getByText(page.title)).toBeTruthy();
    expect(screen.getByText('79 Kč')).toBeTruthy();
    expect(screen.getByText(page.perMonth)).toBeTruthy();
    expect(screen.getByText(page.getPlus)).toBeTruthy();
    expect(
      screen.getByText(page.renewal({store: 'the App Store'})),
    ).toBeTruthy();
    expect(screen.getByLabelText('Close')).toBeTruthy();
  });

  it('says how long it is free, and what follows and when', async () => {
    mockStore.fetchPlusOffering.mockResolvedValue({
      ...monthly,
      freeTrial: {unit: 'week', count: 2},
    });
    await open();

    expect(screen.getByText('Try 14 days free')).toBeTruthy();
    expect(
      screen.getByText(
        '14 days free, then 79 Kč a month from 8 January. Cancel any time in the App Store.',
      ),
    ).toBeTruthy();
  });

  it('lists what is built and not free, with the numbers of the plan', async () => {
    await open();

    expect(perkTitles()).toEqual([
      'AD_FREE',
      'EXTRA_PALETTES',
      'CUSTOM_PALETTE',
      'PLUS_COIN',
      'OWN_CREWS',
      'SESSION_PHOTOS',
    ]);
    expect(screen.getByText('6 more palettes')).toBeTruthy();
    expect(screen.getByText('Up to 20 crews')).toBeTruthy();
    expect(screen.getByText('40 photos on a session')).toBeTruthy();
    expect(screen.getByText("Without Plus it's 20.")).toBeTruthy();
  });

  it('leaves out what is free right now and what the app does not have', async () => {
    mockFlags.groups = false;
    await open({lab: {plan: 'on', treatments: {CUSTOM_PALETTE: 'free'}}});

    expect(perkTitles()).toEqual([
      'AD_FREE',
      'EXTRA_PALETTES',
      'PLUS_COIN',
      'SESSION_PHOTOS',
    ]);
  });

  it('sells nothing until it knows who they are', async () => {
    await open({isLoaded: false});

    expect(screen.getByText(page.loading)).toBeTruthy();
    expect(screen.queryByText('79 Kč')).toBeNull();
    expect(screen.getByLabelText('Close')).toBeTruthy();
  });

  it('says so when the store has nothing, and asks again', async () => {
    mockStore.fetchPlusOffering.mockResolvedValueOnce(null);
    await open();
    expect(screen.getByText(page.unavailable)).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Try again'));
    await settle();
    expect(screen.getByText('79 Kč')).toBeTruthy();
  });

  it('does not say "a month" about a price for a year', async () => {
    mockStore.fetchPlusOffering.mockResolvedValue({
      ...monthly,
      period: {unit: 'year', count: 1},
    });
    await open();
    expect(screen.getByText(page.unavailable)).toBeTruthy();
  });

  it('sells nothing on the web', async () => {
    mockGetPlatform.mockReturnValue(CONST.PLATFORM.WEB);
    await open();

    expect(screen.getByText(page.web)).toBeTruthy();
    expect(screen.queryByText(page.getPlus)).toBeNull();
    expect(screen.queryByText(page.restore)).toBeNull();
    expect(mockStore.fetchPlusOffering).not.toHaveBeenCalled();
  });
});

describe('buying and restoring', () => {
  it.each([
    ['pending', page.pending],
    ['error', page.purchaseError],
    ['unavailable', page.unavailable],
    ['already_owned', page.alreadyOwned],
  ])('says how it went: %s', async (result, text) => {
    mockStore.purchasePlus.mockResolvedValue(result);
    await open();
    fireEvent.press(screen.getByLabelText(page.getPlus));
    await settle();
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('says nothing when they close the sheet of the store', async () => {
    mockStore.purchasePlus.mockResolvedValue('cancelled');
    await open();
    fireEvent.press(screen.getByLabelText(page.getPlus));
    await settle();
    expect(screen.queryByTestId('plus-notice')).toBeNull();
    expect(screen.getByLabelText(page.getPlus)).toBeTruthy();
  });

  it('has nothing more to buy while a payment waits for approval', async () => {
    mockStore.purchasePlus.mockResolvedValue('pending');
    await open();
    fireEvent.press(screen.getByLabelText(page.getPlus));
    await settle();
    expect(screen.queryByLabelText(page.getPlus)).toBeNull();
  });

  it('becomes the page of a member when the store says yes', async () => {
    await open();
    mockStore.purchasePlus.mockImplementation(async () => {
      await Onyx.set(ONYXKEYS.PLUS_STORE_STATE, {
        accountID: ME,
        isActive: true,
        status: 'active',
        expiresAt: NOW + 30 * DAY,
        willRenew: true,
        store: 'APP_STORE',
        updatedAt: NOW,
      });
      return 'success';
    });
    fireEvent.press(screen.getByLabelText(page.getPlus));
    await settle();

    expect(screen.getByText(member.title)).toBeTruthy();
    // Only the store has said so yet.
    expect(screen.getByText(page.stillReaching)).toBeTruthy();
    expect(screen.queryByText(page.getPlus)).toBeNull();
  });

  it('says so when there is nothing to restore', async () => {
    mockStore.restorePlus.mockResolvedValue('nothing_to_restore');
    await open();
    fireEvent.press(screen.getByLabelText(page.restore));
    await settle();
    expect(screen.getByText(page.restoreEmpty)).toBeTruthy();
  });
});

describe('for a member', () => {
  it('says when it renews and for how much, without an offer', async () => {
    await open({plus: {}});

    expect(screen.getByText(member.title)).toBeTruthy();
    expect(
      screen.getByText('Renews on 8 January for 79 Kč, in the App Store.'),
    ).toBeTruthy();
    expect(screen.queryByText(page.getPlus)).toBeNull();
    expect(screen.queryByText(page.freeTitle)).toBeNull();
    expect(
      screen.getByText(member.deleteNote({store: 'the App Store'})),
    ).toBeTruthy();

    fireEvent.press(screen.getByLabelText(member.manage));
    expect(mockStore.openManagePlus).toHaveBeenCalledWith('APP_STORE');
  });

  it('leads to what they pay for', async () => {
    await open({plus: {}});
    fireEvent.press(screen.getByLabelText(member.wearPalette));
    fireEvent.press(screen.getByLabelText(member.mixPalette));
    fireEvent.press(screen.getByLabelText(member.startCrew));
    expect(mockNavigate.mock.calls.flat()).toEqual([
      ROUTES.SETTINGS_COLOR_PALETTE,
      ROUTES.SETTINGS_COLOR_PALETTE_CUSTOM,
      ROUTES.GROUP_CREATE,
    ]);
  });

  it('names the other store, and not the price of this one', async () => {
    await open({plus: {store: 'PLAY_STORE'}});
    expect(
      screen.getByText('Renews on 8 January, in Google Play.'),
    ).toBeTruthy();
    expect(
      screen.getByText(member.otherStore({store: 'Google Play'}), {
        exact: false,
      }),
    ).toBeTruthy();
    expect(mockStore.fetchPlusOffering).not.toHaveBeenCalled();
  });

  it.each([
    [
      'cancelled',
      {status: 'cancelled', will_renew: false},
      "Yours until 8 January. It won't renew.",
    ],
    [
      'a gift for good',
      {
        store: 'KIROKU',
        never_ends: true,
        expires_at: undefined,
        will_renew: false,
      },
      "It's on us, for good.",
    ],
    [
      'a gift with an end',
      {store: 'KIROKU', will_renew: false},
      "It's on us until 8 January.",
    ],
    [
      'far away',
      {expires_at: NOW + 400 * DAY, will_renew: false},
      "Yours until 29 January 2028. It won't renew.",
    ],
    [
      'paused',
      {status: 'paused', store: 'PLAY_STORE'},
      'Paused in Google Play.',
    ],
  ])('says how it stands: %s', async (_name, plus, text) => {
    await open({plus: plus as Partial<PlusRecord>});
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('has nothing to manage about a gift', async () => {
    await open({plus: {store: 'KIROKU', will_renew: false}});
    expect(screen.queryByText(member.manage)).toBeNull();
    expect(screen.queryByText(/doesn't end the subscription/)).toBeNull();
  });

  it('puts a payment that failed first, with the way to fix it', async () => {
    await open({plus: {status: 'grace_period'}});
    fireEvent.press(screen.getByTestId('plus-payment-failed'));
    expect(mockStore.openManagePlus).toHaveBeenCalledWith('APP_STORE');
  });
});

describe('after it ended', () => {
  const ended = {
    status: 'expired',
    expires_at: NOW - 5 * DAY,
    will_renew: false,
  } as const;
  const text =
    'Plus ended on 20 December. Everything you logged is still here.';

  it('says so, and offers it again', async () => {
    await open({plus: ended});
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByLabelText(page.getPlus)).toBeTruthy();
  });

  it('sells nothing while the plan is off', async () => {
    await open({lab: {plan: 'off'}, plus: ended});
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(page.getPlus)).toBeNull();
    expect(perkTitles()).toEqual([]);
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});

describe('with the plan off', () => {
  it('goes back for whoever never had it', async () => {
    await open({lab: {plan: 'off'}});
    expect(mockGoBack).toHaveBeenCalledWith(ROUTES.SETTINGS);
    expect(screen.toJSON()).toBeNull();
  });

  it('waits until it knows', async () => {
    await open({lab: {plan: 'off'}, isLoaded: false});
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(screen.queryByText(page.title)).toBeNull();
  });

  it('still lets a member manage it, without the links to the perks', async () => {
    await open({lab: {plan: 'off'}, plus: {}});
    expect(screen.getByLabelText(member.manage)).toBeTruthy();
    expect(screen.queryByText(member.wearPalette)).toBeNull();
  });
});
