/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open delivers it */

/**
 * Who counts as having reached the place where an experiment's groups differ
 * (docs/experiments.md §2.4). Both groups have to, and nobody else: a group
 * that is only counted where the new thing is drawn can't be compared.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useExperimentExposure from '@hooks/useExperimentExposure';
import * as FeatureFlags from '@libs/FeatureFlags';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config} from '@src/types/onyx';
import type Experiment from '@src/types/onyx/Experiment';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockReportExposure = jest.fn<void, [string, string, string, string]>();
jest.mock('@libs/ProductEvents/reportExposure', () => ({
  __esModule: true,
  default: (...args: [string, string, string, string]) =>
    mockReportExposure(...args),
}));

let mockIsInFront = true;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsInFront,
}));

let mockAreEventsOn = true;
const mockListeners = new Set<() => void>();
jest.mock('@libs/ProductEvents/EventBuffer', () => ({
  isOn: () => mockAreEventsOn,
  subscribe: (listener: () => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  },
}));

function setEventsOn(areEventsOn: boolean) {
  act(() => {
    mockAreEventsOn = areEventsOn;
    mockListeners.forEach(listener => listener());
  });
}

const FLAG = 'SESSION_FEED';

// Buckets 479 and 5851 in `aa_check_1`: on either side of a share of 50.
const IN_TREATMENT = 'AbCdEfGhIjKlMnOpQrStUvWxYz01';
const IN_CONTROL = 'k3Jd8sPq1LmZx7VbN5cR2tYw9HgF';

function experiment(changes: Partial<Experiment> = {}): Experiment {
  return {
    id: 'aa_check_1',
    status: 'running',
    treatment: 50,
    min_version: '1.0.0',
    started_at: 1_800_000_000_000,
    planned_end_at: 1_802_000_000_000,
    steps: [{at: 1_800_000_000_000, treatment: 50}],
    ...changes,
  };
}

function setConfig(
  flags: Config['feature_flags'],
  entry: Experiment | undefined,
): Promise<void> {
  return act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, {
      app_settings: {},
      maintenance: {maintenance_mode: false},
      feature_flags: flags,
      experiments: entry && {[FLAG]: entry},
    });
  });
}

function setAccount(accountID: string | null) {
  act(() => FeatureFlags.setAccountID(accountID));
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
  });
  setAccount(IN_TREATMENT);
  mockIsInFront = true;
  mockAreEventsOn = true;
  mockReportExposure.mockClear();
});

afterEach(() => {
  act(() => FeatureFlags.setIsInternalBuild(false));
});

it.each([
  [IN_TREATMENT, 'treatment'],
  [IN_CONTROL, 'control'],
])('reports %s as %s', async (accountID, group) => {
  setAccount(accountID);
  await setConfig({EXPERIMENTS: true}, experiment());
  renderHook(() => useExperimentExposure(FLAG));

  expect(mockReportExposure.mock.calls).toEqual([
    [accountID, FLAG, 'aa_check_1', group],
  ]);
});

it('reports once the config is there, and once for the same answer', async () => {
  const {rerender} = renderHook(() => useExperimentExposure(FLAG));
  expect(mockReportExposure).not.toHaveBeenCalled();

  await setConfig({EXPERIMENTS: true}, experiment());
  rerender({});
  // Raising the share moves nobody out of treatment, so nothing is new.
  await setConfig({EXPERIMENTS: true}, experiment({treatment: 90}));
  expect(mockReportExposure).toHaveBeenCalledTimes(1);
});

it('reports the next account that signs in while the screen stays', async () => {
  await setConfig({EXPERIMENTS: true}, experiment());
  renderHook(() => useExperimentExposure(FLAG));
  setAccount(null);
  setAccount(IN_CONTROL);

  const groups = mockReportExposure.mock.calls.map(([accountID, , , group]) => [
    accountID,
    group,
  ]);
  expect(groups).toEqual([
    [IN_TREATMENT, 'treatment'],
    [IN_CONTROL, 'control'],
  ]);
});

it.each([
  ['experiments are off', {}, experiment()],
  ['the flag has no experiment', {EXPERIMENTS: true}, undefined],
  [
    'the experiment is stopped',
    {EXPERIMENTS: true},
    experiment({status: 'stopped'}),
  ],
  ['a remote on decides', {EXPERIMENTS: true, [FLAG]: true}, experiment()],
  ['a remote off decides', {EXPERIMENTS: true, [FLAG]: false}, experiment()],
  [
    'the app is too old',
    {EXPERIMENTS: true},
    experiment({min_version: '999.0.0'}),
  ],
])('reports nobody when %s', async (_, flags, entry) => {
  await setConfig(flags, entry);
  renderHook(() => useExperimentExposure(FLAG));

  expect(mockReportExposure).not.toHaveBeenCalled();
});

it('reports nobody on an internal install or signed out', async () => {
  await setConfig({EXPERIMENTS: true}, experiment());
  act(() => FeatureFlags.setIsInternalBuild(true));
  renderHook(() => useExperimentExposure(FLAG)).unmount();
  act(() => FeatureFlags.setIsInternalBuild(false));
  setAccount(null);
  renderHook(() => useExperimentExposure(FLAG));

  expect(mockReportExposure).not.toHaveBeenCalled();
});

// The setting is in Settings, with Home mounted under it.
it('waits for events to be on, and for the screen to be in front', async () => {
  mockAreEventsOn = false;
  await setConfig({EXPERIMENTS: true}, experiment());
  const {rerender} = renderHook(() => useExperimentExposure(FLAG));
  expect(mockReportExposure).not.toHaveBeenCalled();

  mockIsInFront = false;
  rerender({});
  setEventsOn(true);
  expect(mockReportExposure).not.toHaveBeenCalled();

  mockIsInFront = true;
  rerender({});
  expect(mockReportExposure.mock.calls).toEqual([
    [IN_TREATMENT, FLAG, 'aa_check_1', 'treatment'],
  ]);
});

it('reports when events come on while the screen is in front', async () => {
  mockAreEventsOn = false;
  await setConfig({EXPERIMENTS: true}, experiment());
  renderHook(() => useExperimentExposure(FLAG));
  setEventsOn(true);

  expect(mockReportExposure).toHaveBeenCalledTimes(1);
});
