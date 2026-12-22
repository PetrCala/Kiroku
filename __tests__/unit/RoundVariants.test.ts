/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * The switch between the round controls being compared: it works in dev and
 * ad-hoc builds, at once, and can't change anything in a build people have.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useRoundVariants from '@hooks/useRoundVariants';
import {setRoundVariants} from '@userActions/RoundVariants';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@src/CONFIG', () => {
  const actual = jest.requireActual<{default: Record<string, unknown>}>(
    '@src/CONFIG',
  );
  return {__esModule: true, default: {...actual.default}};
});

const DEFAULTS = {roundControl: 'button', absentDrinks: 'step'};

function setBuild(build: 'dev' | 'adhoc' | 'release') {
  const config = CONFIG as {IS_IN_DEVELOPMENT: boolean; IS_IN_ADHOC: boolean};
  config.IS_IN_DEVELOPMENT = build === 'dev';
  config.IS_IN_ADHOC = build === 'adhoc';
}

describe('round variants', () => {
  beforeAll(() => {
    Onyx.init({keys: ONYXKEYS});
  });

  beforeEach(async () => {
    await act(async () => {
      await Onyx.clear();
    });
  });

  it.each(['dev', 'adhoc'] as const)(
    'changes on the spot in a build of kind %s, one choice at a time',
    async build => {
      setBuild(build);
      const {result} = renderHook(() => useRoundVariants());
      expect(result.current).toEqual(DEFAULTS);

      act(() => setRoundVariants({roundControl: 'scope'}));
      await waitFor(() =>
        expect(result.current).toEqual({...DEFAULTS, roundControl: 'scope'}),
      );

      act(() => setRoundVariants({absentDrinks: 'give'}));
      await waitFor(() =>
        expect(result.current).toEqual({
          roundControl: 'scope',
          absentDrinks: 'give',
        }),
      );
    },
  );

  it('has the defaults in a release build, whatever the device holds', async () => {
    const held = {roundControl: 'scope', absentDrinks: 'give'} as const;
    await act(async () => {
      await Onyx.set(ONYXKEYS.ROUND_VARIANTS, held);
    });
    // A build that may switch reads the held choice, so it did arrive.
    setBuild('dev');
    const {result} = renderHook(() => useRoundVariants());
    await waitFor(() => expect(result.current).toEqual(held));

    setBuild('release');
    const release = renderHook(() => useRoundVariants());
    expect(release.result.current).toEqual(DEFAULTS);
  });

  it('writes nothing in a release build', () => {
    setBuild('release');
    const merge = jest.spyOn(Onyx, 'merge');
    setRoundVariants({roundControl: 'scope'});
    expect(merge).not.toHaveBeenCalled();
    merge.mockRestore();
  });
});
