/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The iOS beta check behind `getEnvironment()`: a TestFlight install is the
 * staging environment, everything else is not, and the check never rejects,
 * so `getEnvironment()` always settles.
 */
import betaChecker from '@libs/Environment/betaChecker/index.ios';

const mockGetInstallerPackageName = jest.fn<Promise<string>, []>();

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {
    getInstallerPackageName: () => mockGetInstallerPackageName(),
  },
}));

describe('betaChecker (iOS)', () => {
  it('counts a TestFlight install as beta', async () => {
    mockGetInstallerPackageName.mockResolvedValue('TestFlight');
    await expect(betaChecker.isBetaBuild()).resolves.toBe(true);
  });

  it.each(['AppStore', 'Other'])('does not count %s as beta', async name => {
    mockGetInstallerPackageName.mockResolvedValue(name);
    await expect(betaChecker.isBetaBuild()).resolves.toBe(false);
  });

  it('answers false when the receipt cannot be read', async () => {
    mockGetInstallerPackageName.mockRejectedValue(new Error('no receipt'));
    await expect(betaChecker.isBetaBuild()).resolves.toBe(false);
  });
});
