/** Where Plus can be bought, which decides about our own ads too. */
import getPlatform from '@libs/getPlatform';
import {getOwnStore, isSoldHere} from '@libs/Plus/ownStore';
import CONST from '@src/CONST';

// Asked for while the app's modules load, so it needs an answer from the start.
jest.mock('@libs/getPlatform', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- Node's module shape
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));
const mockGetPlatform = jest.mocked(getPlatform);

const {IOS, ANDROID, WEB} = CONST.PLATFORM;

it.each([
  [IOS, 'APP_STORE'],
  [ANDROID, 'PLAY_STORE'],
] as const)('is sold on %s, in its own store', (platform, store) => {
  mockGetPlatform.mockReturnValue(platform);
  expect(getOwnStore()).toBe(store);
  expect(isSoldHere(undefined)).toBe(true);
});

it("isn't sold on the web, except in the pretend store", () => {
  mockGetPlatform.mockReturnValue(WEB);
  expect(getOwnStore()).toBeUndefined();
  expect(isSoldHere(undefined)).toBe(false);
  expect(isSoldHere({plan: 'on', store: {isOn: false}})).toBe(false);
  expect(isSoldHere({store: {isOn: true}})).toBe(true);
});
