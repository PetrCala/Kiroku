/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule, ENVIRONMENT) are dictated by the mocked modules */
import getEnvironment from '@libs/Environment/getEnvironment';
import CONST from '@src/CONST';

const mockIsBetaBuild = jest.fn<Promise<boolean>, []>();
jest.mock('@libs/Environment/betaChecker', () => ({
  __esModule: true,
  default: {isBetaBuild: () => mockIsBetaBuild()},
}));

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: {ENVIRONMENT: 'production'},
}));

describe('getEnvironment', () => {
  it('runs the beta check once for callers that ask before it answers', async () => {
    let answer: (isBeta: boolean) => void = () => {};
    mockIsBetaBuild.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );

    const early = [getEnvironment(), getEnvironment(), getEnvironment()];
    answer(true);

    await expect(Promise.all(early)).resolves.toEqual([
      CONST.ENVIRONMENT.STAGING,
      CONST.ENVIRONMENT.STAGING,
      CONST.ENVIRONMENT.STAGING,
    ]);
    await expect(getEnvironment()).resolves.toBe(CONST.ENVIRONMENT.STAGING);
    expect(mockIsBetaBuild).toHaveBeenCalledTimes(1);
  });
});
