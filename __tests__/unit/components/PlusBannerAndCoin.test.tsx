/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open and the lab deliver it */

/**
 * The row of Kiroku Plus in Settings and the coin next to a name: who sees
 * them, and that nobody does with the plan off.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import {SupporterBadgeForUser} from '@components/SupporterBadge';
import * as FeatureFlags from '@libs/FeatureFlags';
import PlusBanner from '@screens/Settings/Plus/PlusBanner';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {PlusLab, PlusRecord} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockNavigate = jest.fn();
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: (route: string) => mockNavigate(route) as unknown},
}));
// For the supporter badge, which is back while the plan is off.
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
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
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/SessionScale', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: unknown}>('react-native').Text,
}));
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: jest.requireActual<{Pressable: unknown}>(
    'react-native',
  ).Pressable,
}));

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-25T12:00:00').getTime();
const COIN = 'Has Kiroku Plus';
const record: PlusRecord = {
  status: 'active',
  since: NOW - 40 * DAY,
  expires_at: NOW + 14 * DAY,
  will_renew: true,
  store: 'APP_STORE',
  updated_at: NOW,
};

async function seed(lab: PlusLab, plus?: Partial<PlusRecord>) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.PLUS_LAB]: lab,
      [ONYXKEYS.USER_DATA_HYDRATED]: true,
      [ONYXKEYS.USER_PRIVATE_DATA]: plus ? {plus: {...record, ...plus}} : {},
      [ONYXKEYS.USER_DATA_LIST]: {
        friend: {is_supporter: true},
        other: {is_supporter: false},
      },
    });
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockNavigate.mockReset();
  await act(async () => {
    await Onyx.clear();
    FeatureFlags.setAccountID('me');
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the row in Settings', () => {
  it('says what Plus is, and opens its page', async () => {
    await seed({plan: 'on'});
    render(<PlusBanner />);
    expect(
      screen.getByText('No ads, more palettes and a coin by your name'),
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('plus-banner'));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('settings'),
    );
  });

  it.each([
    ['renews', {}, 'Renews on 8 January'],
    [
      'ends',
      {status: 'cancelled', will_renew: false} as const,
      'Yours until 8 January',
    ],
    [
      'a payment that failed',
      {status: 'grace_period'} as const,
      "The last payment didn't go through",
    ],
    [
      'a gift for good',
      {
        store: 'KIROKU',
        never_ends: true,
        expires_at: undefined,
        will_renew: false,
      } as const,
      "It's on us, for good.",
    ],
  ])('says how it stands: %s', async (_name, plus, text) => {
    await seed({plan: 'on'}, plus);
    render(<PlusBanner />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('is there with the plan off only for whoever pays', async () => {
    await seed({plan: 'off'});
    render(<PlusBanner />);
    expect(screen.toJSON()).toBeNull();

    await seed({plan: 'off'}, {});
    expect(screen.getByText('Renews on 8 January')).toBeTruthy();
  });

  it.each([
    ['grace_period', "The last payment didn't go through"],
    ['paused', 'Paused in the App Store.'],
    ['cancelled', 'Manage or cancel'],
  ] as const)(
    'leads to a subscription that gives nothing now: %s',
    async (status, text) => {
      await seed({plan: 'off'}, {status, expires_at: NOW - 5 * DAY});
      render(<PlusBanner />);
      expect(screen.getByText(text)).toBeTruthy();
    },
  );

  it('is gone with the plan off once the subscription is over', async () => {
    await seed({plan: 'off'}, {status: 'expired', expires_at: NOW - 5 * DAY});
    render(<PlusBanner />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('the coin next to a name', () => {
  it('is there for a friend who has Plus, and for no one else', async () => {
    await seed({plan: 'on'});
    const {rerender} = render(<SupporterBadgeForUser userID="friend" />);
    expect(screen.getByLabelText(COIN)).toBeTruthy();
    rerender(<SupporterBadgeForUser userID="other" />);
    expect(screen.queryByLabelText(COIN)).toBeNull();
  });

  it('is there for oneself with Plus', async () => {
    await seed({plan: 'on'}, {});
    render(<SupporterBadgeForUser userID="me" />);
    expect(screen.getByLabelText(COIN)).toBeTruthy();
  });

  it('opens the plan where it takes a tap', async () => {
    await seed({plan: 'on'});
    render(<SupporterBadgeForUser userID="friend" isPressable />);
    fireEvent.press(screen.getByLabelText(COIN));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('coin'),
    );
  });

  it('is not there with the plan off', async () => {
    await seed({plan: 'off'}, {});
    render(<SupporterBadgeForUser userID="me" />);
    expect(screen.queryByLabelText(COIN)).toBeNull();
  });
});
