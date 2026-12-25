/** Where a tap on one of your own sessions leads, by the state it's in. */
import Navigation from '@libs/Navigation/Navigation';
import openOwnSession from '@libs/openOwnSession';
import * as DS from '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@userActions/DrinkingSession', () => ({
  navigateToEditSessionScreen: jest.fn(() => Promise.resolve()),
  navigateToOngoingSessionScreen: jest.fn(),
  updateLocalData: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- dictated by Node module shape
  __esModule: true,
  default: {navigate: jest.fn()},
}));

const finished = {start_time: 1, end_time: 2} as DrinkingSession;
const running = {start_time: 1, ongoing: true} as DrinkingSession;
const settle = () =>
  new Promise<void>(resolve => {
    setTimeout(resolve, 0);
  });

beforeEach(() => {
  jest.clearAllMocks();
});

it("opens a finished session's page", () => {
  openOwnSession('s1', finished, 'live');
  expect(Navigation.navigate).toHaveBeenCalledWith(
    ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
  );
});

it('opens the live screen without touching what it already holds', async () => {
  openOwnSession('s1', running, 's1');
  await settle();
  expect(DS.updateLocalData).not.toHaveBeenCalled();
  expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
});

it('puts a running session on the live screen when nothing is there', async () => {
  openOwnSession('s1', running, undefined);
  await settle();
  expect(DS.updateLocalData).toHaveBeenCalledWith(
    ONYXKEYS.ONGOING_SESSION_DATA,
    running,
    's1',
  );
  expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
});

it('edits one that was never closed while another is live', async () => {
  openOwnSession('s1', running, 's2');
  await settle();
  expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('s1', {
    ...running,
    ongoing: false,
  });
  expect(DS.updateLocalData).not.toHaveBeenCalled();
  expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
});
