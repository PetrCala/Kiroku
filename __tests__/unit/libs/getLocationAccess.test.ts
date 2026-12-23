import * as Location from 'expo-location';
import getLocationAccess from '@libs/Permissions/getLocationAccess/index';

const mockGetPermissions = jest.mocked(Location.getForegroundPermissionsAsync);

type Permissions = Awaited<
  ReturnType<typeof Location.getForegroundPermissionsAsync>
>;

const answer = (value: Partial<Permissions>) =>
  mockGetPermissions.mockResolvedValue(value as Permissions);

it.each([
  ['nothing granted', {granted: false}, 'none'],
  // A browser that says only this much is `unknown`. A phone always knows.
  ['nobody asked yet', {granted: false, canAskAgain: true}, 'none'],
  ['both on Android', {granted: true, android: {accuracy: 'fine'}}, 'precise'],
  [
    'only the approximate location on Android',
    {granted: true, android: {accuracy: 'coarse'}},
    'approximate',
  ],
  // iOS doesn't say which of its two it is.
  ['iOS', {granted: true, ios: {scope: 'whenInUse'}}, 'precise'],
] as const)('%s', async (_name, permissions, expected) => {
  answer(permissions);
  await expect(getLocationAccess()).resolves.toBe(expected);
});

it('counts a failed check as nothing granted', async () => {
  mockGetPermissions.mockRejectedValue(new Error('no module'));
  await expect(getLocationAccess()).resolves.toBe('none');
});
