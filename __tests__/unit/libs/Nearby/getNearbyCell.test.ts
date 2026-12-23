/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import getCurrentPosition from '@libs/getCurrentPosition';
import getNearbyCell from '@libs/Nearby/getNearbyCell';

jest.mock('@libs/getCurrentPosition', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockPosition = getCurrentPosition as jest.MockedFunction<
  typeof getCurrentPosition
>;

const NOW = 1_790_000_000_000;
const GOOD = {
  latitude: 50.0874654,
  longitude: 14.4212535,
  accuracy: 20,
  timestamp: NOW,
  isMocked: false,
};
const CELL = {z: 15, x: 17696, y: 11100};

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('gives back the square and nothing else', async () => {
  mockPosition.mockResolvedValue(GOOD);
  const reading = await getNearbyCell(undefined);
  expect(reading).toEqual({status: 'ok', cell: CELL});
  expect(JSON.stringify(reading)).not.toMatch(/50\.|14\.|accuracy|latitude/);
});

it('keeps the square sent last while the place is only just outside it', async () => {
  // The square's west edge is at 14.4140625; this is some 70 metres past it.
  mockPosition.mockResolvedValue({...GOOD, longitude: 14.41308});
  const last = CELL;
  await expect(getNearbyCell(last)).resolves.toEqual({
    status: 'ok',
    cell: last,
  });
  await expect(getNearbyCell(undefined)).resolves.toEqual({
    status: 'ok',
    cell: {...CELL, x: CELL.x - 1},
  });
});

it.each([
  ['no position', null, 'none'],
  ['a mocked one', {...GOOD, isMocked: true}, 'none'],
  ['a stale one', {...GOOD, timestamp: NOW - 3 * 60 * 1000}, 'none'],
  ['a vague one', {...GOOD, accuracy: 501}, 'rough'],
  [
    'one that does not say how good it is',
    {...GOOD, accuracy: undefined},
    'rough',
  ],
] as const)('has no square for %s', async (_name, position, status) => {
  mockPosition.mockResolvedValue(position);
  await expect(getNearbyCell(CELL)).resolves.toEqual({status});
});

it('takes a position that is just good enough', async () => {
  mockPosition.mockResolvedValue({...GOOD, accuracy: 500});
  await expect(getNearbyCell(undefined)).resolves.toEqual({
    status: 'ok',
    cell: CELL,
  });
});
