/**
 * The switch between the round controls being compared: it works in dev and
 * ad-hoc builds, at once, and can't change anything in a build people have.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useRoundVariants from '@hooks/useRoundVariants';
import {setRoundVariants} from '@userActions/RoundVariants';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

jest.mock('@src/CONFIG', () => {
  const actual = jest.requireActual<{default: Record<string, unknown>}>(
    '@src/CONFIG',
  );
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Node module shape
  return {__esModule: true, default: {...actual.default}};
});

const config = CONFIG as {IS_IN_DEVELOPMENT: boolean; IS_IN_ADHOC: boolean};

function setBuild(build: 'dev' | 'adhoc' | 'release') {
  config.IS_IN_DEVELOPMENT = build === 'dev';
  config.IS_IN_ADHOC = build === 'adhoc';
}

const settle = () =>
  act(async () => {
    await waitForBatchedUpdates();
  });

describe('round variants', () => {
  beforeAll(() => {
    Onyx.init({keys: ONYXKEYS});
  });

  beforeEach(async () => {
    await Onyx.clear();
    await waitForBatchedUpdates();
  });

  it.each(['dev', 'adhoc'] as const)(
    'changes on the spot in a build of kind %s, one choice at a time',
    async build => {
      setBuild(build);
      const {result} = renderHook(() => useRoundVariants());
      await settle();
      expect(result.current).toEqual({
        roundControl: 'button',
        absentDrinks: 'step',
      });

      setRoundVariants({roundControl: 'scope'});
      await settle();
      expect(result.current).toEqual({
        roundControl: 'scope',
        absentDrinks: 'step',
      });

      setRoundVariants({absentDrinks: 'give'});
      await settle();
      expect(result.current).toEqual({
        roundControl: 'scope',
        absentDrinks: 'give',
      });
    },
  );

  it('has the defaults in a release build, whatever the device holds', async () => {
    setBuild('release');
    await Onyx.set(ONYXKEYS.ROUND_VARIANTS, {
      roundControl: 'scope',
      absentDrinks: 'give',
    });
    const {result} = renderHook(() => useRoundVariants());
    await settle();
    expect(result.current).toEqual({
      roundControl: 'button',
      absentDrinks: 'step',
    });
  });

  it('writes nothing in a release build', async () => {
    setBuild('release');
    const merge = jest.spyOn(Onyx, 'merge');
    setRoundVariants({roundControl: 'scope'});
    expect(merge).not.toHaveBeenCalled();
    merge.mockRestore();
  });
});
