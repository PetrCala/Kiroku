/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * "Recap (test)": it only opens on builds that don't come from a store, keeps
 * its draft to itself, and writes nothing whichever way it's left.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {MorningRecapProps} from '@components/MorningRecap';
import Navigation from '@libs/Navigation/Navigation';
import MorningRecapPreviewScreen from '@screens/MorningRecap/MorningRecapPreviewScreen';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {DrinkingSessionList} from '@src/types/onyx';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const {night, now, sessionId, sessions} = SAMPLE_NIGHTS.fiveDrinks;

const mockNow = now;
let mockEnvironment: string;
let mockStored: DrinkingSessionList | undefined;
let mockRecap: MorningRecapProps | undefined;

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () => Promise.resolve(mockEnvironment),
}));
jest.mock('@libs/MorningRecap', () => ({
  ...jest.requireActual<Record<string, unknown>>('@libs/MorningRecap'),
  __esModule: true,
  getRecapNow: () => mockNow,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key, preferredLocale: 'en'}),
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/MorningRecap/useRecapDrinks', () => ({
  __esModule: true,
  default: () => ({
    drinkKeys: ['beer', 'wine'],
    drinksToUnits: {beer: 1, wine: 0},
    getDrink: (key: string) => ({key, volume_ml: 300}),
  }),
}));
jest.mock('@components/MorningRecap/useRecapOpening', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@components/MorningRecap', () => ({
  __esModule: true,
  default: (props: MorningRecapProps) => {
    mockRecap = props;
    return null;
  },
}));
jest.mock('@screens/MorningRecap/MorningRecapFrame', () => {
  const {useEffect} = jest.requireActual<typeof React>('react');
  function Frame({
    exit,
    children,
  }: {
    exit?: {then: () => void};
    children: (size: {width: number; height: number}) => React.ReactNode;
  }) {
    useEffect(() => exit?.then(), [exit]);
    return children({width: 390, height: 763});
  }
  return {__esModule: true, default: Frame};
});

type ScreenProps = React.ComponentProps<typeof MorningRecapPreviewScreen>;

/** Opens the preview, and lets it find out which build this is. */
async function open(id = sessionId) {
  const route = {
    key: 'preview',
    name: SCREENS.RECAP_PREVIEW,
    params: {sessionId: id},
  } as ScreenProps['route'];
  render(
    <MorningRecapPreviewScreen
      route={route}
      navigation={{} as ScreenProps['navigation']}
    />,
  );
  await act(async () => {});
}

function recap(): MorningRecapProps {
  if (!mockRecap) {
    throw new Error('No recap is shown');
  }
  return mockRecap;
}

const isNotFound = () => !!screen.queryByTestId('not-found');

beforeEach(() => {
  jest.clearAllMocks();
  mockEnvironment = CONST.ENVIRONMENT.STAGING;
  mockStored = sessions.stored;
  mockRecap = undefined;
});

describe('MorningRecapPreviewScreen', () => {
  it('shows the recap of the session, as a test', async () => {
    await open();
    expect(recap()).toMatchObject({isTest: true, now});
    expect(recap().night.id).toBe(sessionId);
    expect(recap().plan.drinkCount).toBe(5);
  });

  it('is not found in a build from a store', async () => {
    mockEnvironment = CONST.ENVIRONMENT.PROD;
    await open();
    expect(isNotFound()).toBe(true);
    expect(mockRecap).toBeUndefined();
  });

  it('is not found for a session that is gone or has no drinks', async () => {
    await open('another');
    expect(isNotFound()).toBe(true);
    screen.unmount();
    mockStored = {[sessionId]: {...night, entries: {}}};
    await open();
    expect(isNotFound()).toBe(true);
  });

  it('waits for the sessions', async () => {
    mockStored = undefined;
    await open();
    expect(isNotFound()).toBe(false);
    expect(mockRecap).toBeUndefined();
  });

  it('keeps what is added, taken back and the step to itself', async () => {
    await open();
    const question = recap().plan.questions[0];
    act(() => {
      expect(recap().onAdd(question, 'beer')).toBe('ok');
    });
    act(() => {
      expect(recap().onAdd(question, 'wine')).toBe('no-units');
    });
    const added = recap().draft?.added ?? [];
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({key: 'beer', volume_ml: 300, question});
    act(() => recap().onStepChange(2));
    expect(recap().draft?.step).toBe(2);
    act(() => recap().onTakeBack(added[0].id));
    expect(recap().draft?.added).toEqual([]);
  });

  it.each(['onSave', 'onClose'] as const)('just closes on %s', async name => {
    await open();
    act(() => recap()[name]());
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).toHaveBeenCalledWith(ROUTES.HOME);
  });
});
