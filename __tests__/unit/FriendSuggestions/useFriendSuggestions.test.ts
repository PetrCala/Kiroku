/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * When Home asks who to suggest, and when the row rests
 * (docs/friend-suggestions.md, 4). On the real store and with the real actions,
 * with only the server made up.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import OnyxCache from 'react-native-onyx/dist/OnyxCache';
import useFriendSuggestions from '@hooks/useFriendSuggestions';
import * as API from '@libs/API';
import {READ_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  FriendSuggestions,
  FriendSuggestionsPacing,
  UserDataList,
} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@libs/Network/SequentialQueue', () => ({
  waitForIdle: () => Promise.resolve(),
}));
jest.mock('@userActions/Friends', () => ({}));

let mockUserID = 'me';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: mockUserID}}),
}));

let mockUsers: Record<string, unknown> = {};
jest.mock('@components/OnyxProvider', () => ({
  useUserData: () => mockUsers,
}));
let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
}));
let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
let mockComeToFront: () => void = () => {};
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: (callback: () => void) => {
    mockComeToFront = callback;
  },
}));
// Its own midnight is in `useToday.test`. Noon of the day the clock is on.
jest.mock('@hooks/useToday', () => ({
  __esModule: true,
  default: () => new Date(Date.now()).setHours(12, 0, 0, 0),
}));
const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const {READ_RETRY_INTERVAL} = CONST.FRIEND_SUGGESTIONS;

let clock = new Date(2026, 11, 1, 10).getTime();
let accounts = 0;

const USERS = (userID: string) =>
  ({
    [userID]: {profile: {display_name: 'Me'}, friends: {ann: true}},
    ann: {profile: {display_name: 'Ann'}},
    cat: {profile: {display_name: 'Cat'}},
  }) as unknown as UserDataList;

const PEOPLE = {
  cat: {rank: 0, mutual_friend_count: 1, mutual_friend_ids: ['ann']},
};

/** What the server has on its mind. Read as an update of the store. */
function answer(value: FriendSuggestions) {
  mockedRequest.mockImplementation(async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, value);
    return {jsonCode: 200, onyxData: []};
  });
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) {
      // eslint-disable-next-line no-await-in-loop -- one tick after another
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });

/** Like at launch: it's stored, and has yet to be read into memory. */
function forget(key: OnyxKey) {
  OnyxCache.drop(key);
  OnyxCache.addKey(key);
}

type Props = {isAllowed: boolean; isOnScreen: boolean};

async function renderRow(props: Partial<Props> = {}) {
  const initialProps = {isAllowed: true, isOnScreen: true, ...props};
  const view = renderHook(
    ({isAllowed, isOnScreen}: Props) =>
      useFriendSuggestions(mockUserID, isAllowed, isOnScreen),
    {initialProps},
  );
  await settle();
  const rerender = async (next: Partial<Props> = {}) => {
    view.rerender({...initialProps, ...next});
    await settle();
  };
  return {
    rerender,
    getPeople: () => view.result.current.people.map(({userID}) => userID),
    getRow: () => view.result.current,
    /** Another tab, and back. */
    comeBack: async () => {
      mockIsFocused = false;
      await rerender();
      mockIsFocused = true;
      await rerender();
    },
  };
}

function readPacing(): Promise<FriendSuggestionsPacing | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.FRIEND_SUGGESTIONS_PACING,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

const dayBefore = (days: number) => {
  const date = new Date(clock - days * DAY);
  return `${date.getFullYear()}-${`0${date.getMonth() + 1}`.slice(-2)}-${`0${date.getDate()}`.slice(-2)}`;
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  // What a launch remembers about its reads goes by the account.
  accounts++;
  mockUserID = `me-${accounts}`;
  mockUsers = USERS(mockUserID);
  mockIsFocused = true;
  mockIsOffline = false;
  clock += 40 * DAY;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  mockedRequest.mockReset();
  answer({items: PEOPLE, fetched_at: clock});
  await Onyx.clear();
  await settle();
});
afterEach(() => jest.restoreAllMocks());

describe('asking the server', () => {
  it('once a day, when Home comes into view', async () => {
    const row = await renderRow();
    expect(mockedRequest.mock.calls.map(([command]) => command)).toEqual([
      READ_COMMANDS.OPEN_FRIEND_SUGGESTIONS,
    ]);
    expect(row.getPeople()).toEqual(['cat']);

    clock += 11 * HOUR;
    await row.comeBack();
    act(() => mockComeToFront());
    await settle();
    expect(mockedRequest).toHaveBeenCalledTimes(1);

    clock += 13 * HOUR;
    await row.comeBack();
    expect(mockedRequest).toHaveBeenCalledTimes(2);
  });

  // A phone left on Home overnight.
  it('when the app comes to the front on another day', async () => {
    const row = await renderRow();
    clock += DAY;
    await row.rerender();
    mockedRequest.mockClear();
    // The day alone has asked already. Coming to the front does too, when the
    // last answer is from before.
    await act(() =>
      Onyx.merge(ONYXKEYS.FRIEND_SUGGESTIONS, {fetched_at: clock - DAY}),
    );
    clock += READ_RETRY_INTERVAL;
    act(() => mockComeToFront());
    await settle();
    expect(mockedRequest).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => Promise<unknown> | void, Partial<Props>]>([
    ['without a place for it', () => {}, {isAllowed: false}],
    [
      'offline',
      () => {
        mockIsOffline = true;
      },
      {},
    ],
    [
      'switched off',
      () => Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {is_off: true}),
      {},
    ],
    [
      'hidden for a while',
      () =>
        Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
          fetched_at: clock - 10 * DAY,
          snoozed_until: clock + 1,
        }),
      {},
    ],
    [
      'resting',
      () =>
        Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS_PACING, {
          untouched_days: 5,
          last_day: dayBefore(14),
        }),
      {},
    ],
  ])('never %s', async (_when, set, props) => {
    await set();
    const row = await renderRow(props);
    act(() => mockComeToFront());
    await settle();
    expect(mockedRequest).not.toHaveBeenCalled();
    expect(row.getPeople()).toEqual([]);
  });

  it('not before today’s answer is in from the device', async () => {
    await Onyx.multiSet({
      [ONYXKEYS.FRIEND_SUGGESTIONS]: {items: PEOPLE, fetched_at: clock},
      [ONYXKEYS.FRIEND_SUGGESTIONS_PACING]: {untouched_days: 0},
    });
    forget(ONYXKEYS.FRIEND_SUGGESTIONS);
    const row = await renderRow();
    expect(row.getPeople()).toEqual(['cat']);
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('waits for Home to be in front', async () => {
    mockIsFocused = false;
    const row = await renderRow();
    expect(mockedRequest).not.toHaveBeenCalled();
    mockIsFocused = true;
    await row.rerender();
    expect(mockedRequest).toHaveBeenCalledTimes(1);
  });

  it('as soon as the connection is back', async () => {
    mockIsOffline = true;
    const row = await renderRow();
    mockIsOffline = false;
    await row.rerender();
    expect(mockedRequest).toHaveBeenCalledTimes(1);
  });

  it('again once the 30 days or the rest are over', async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
      fetched_at: clock - 30 * DAY,
      snoozed_until: clock,
    });
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS_PACING, {
      untouched_days: 5,
      last_day: dayBefore(15),
    });
    const row = await renderRow();
    expect(mockedRequest).toHaveBeenCalledTimes(1);
    expect(row.getPeople()).toEqual(['cat']);
  });

  it('at once when it is switched on again on the same day', async () => {
    const row = await renderRow();
    await act(() =>
      Onyx.merge(ONYXKEYS.FRIEND_SUGGESTIONS, {is_off: true, items: null}),
    );
    await settle();
    expect(row.getPeople()).toEqual([]);
    await act(() =>
      Onyx.merge(ONYXKEYS.FRIEND_SUGGESTIONS, {
        is_off: null,
        fetched_at: null,
      }),
    );
    await settle();
    expect(mockedRequest).toHaveBeenCalledTimes(2);
    expect(row.getPeople()).toEqual(['cat']);
  });

  it('not right after a read that failed', async () => {
    mockedRequest.mockRejectedValue(new Error('Failed to fetch'));
    const row = await renderRow();
    await row.comeBack();
    expect(mockedRequest).toHaveBeenCalledTimes(1);
    clock += READ_RETRY_INTERVAL;
    await row.comeBack();
    expect(mockedRequest).toHaveBeenCalledTimes(2);
  });

  it('for the next account, whose row starts empty', async () => {
    const first = await renderRow();
    expect(first.getPeople()).toEqual(['cat']);
    mockUserID = `${mockUserID}-next`;
    mockUsers = USERS(mockUserID);
    await act(() => Onyx.clear());
    const row = await renderRow();
    expect(mockedRequest).toHaveBeenCalledTimes(2);
    expect(row.getPeople()).toEqual(['cat']);
  });
});

describe('the rest', () => {
  const store = (pacing?: FriendSuggestionsPacing) =>
    Onyx.multiSet({
      [ONYXKEYS.FRIEND_SUGGESTIONS]: {items: PEOPLE, fetched_at: clock},
      ...(pacing ? {[ONYXKEYS.FRIEND_SUGGESTIONS_PACING]: pacing} : {}),
    });

  it('counts a day on which the row was in view', async () => {
    await store();
    const row = await renderRow({isOnScreen: false});
    expect(row.getPeople()).toEqual(['cat']);
    expect(await readPacing()).toBeUndefined();

    await row.rerender({isOnScreen: true});
    expect(await readPacing()).toEqual({
      untouched_days: 1,
      last_day: dayBefore(0),
    });
  });

  it('doesn’t count a day without a row, or with Home behind something', async () => {
    await store();
    mockIsFocused = false;
    const row = await renderRow();
    expect(await readPacing()).toBeUndefined();
    mockIsFocused = true;
    mockUsers = {};
    await row.rerender();
    expect(await readPacing()).toBeUndefined();
  });

  it('is known before the row is drawn', async () => {
    await store({untouched_days: 5, last_day: dayBefore(1)});
    forget(ONYXKEYS.FRIEND_SUGGESTIONS_PACING);
    const drawn: number[] = [];
    renderHook(() => {
      const {people} = useFriendSuggestions(mockUserID, true, false);
      drawn.push(people.length);
    });
    await settle();
    expect(drawn.length).toBeGreaterThan(1);
    expect(Math.max(...drawn)).toBe(0);
  });

  it('comes the day after the fifth', async () => {
    await store({untouched_days: 4, last_day: dayBefore(1)});
    const row = await renderRow();
    expect((await readPacing())?.untouched_days).toBe(5);
    expect(row.getPeople()).toEqual(['cat']);

    clock += DAY;
    await row.rerender();
    expect(row.getPeople()).toEqual([]);
  });

  it.each<
    [string, (row: ReturnType<typeof useFriendSuggestions>) => void, number]
  >([
    ['a tap', row => row.onUse(), 0],
    ['a swipe', row => row.onScrolled(160), 0],
    ['being put back where it was', row => row.onScrolled(0), 5],
  ])('after %s', async (_what, use, untouchedDays) => {
    await store({untouched_days: 4, last_day: dayBefore(1)});
    const row = await renderRow();
    act(() => use(row.getRow()));
    await settle();
    expect((await readPacing())?.untouched_days).toBe(untouchedDays);
  });

  it('remembers how far the row was scrolled', async () => {
    await store();
    const row = await renderRow();
    act(() => row.getRow().onScrolled(320));
    await settle();
    expect(row.getRow().getOffset()).toBe(320);
  });
});

// Last: from here on this launch takes the server for one without the routes.
it('takes a 404 for nobody, and doesn’t ask again', async () => {
  await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
    items: PEOPLE,
    fetched_at: clock - DAY,
  });
  mockedRequest.mockRejectedValue(
    new HttpsError({message: 'Not Found', status: '404'}),
  );
  const row = await renderRow();
  expect(row.getPeople()).toEqual([]);
  clock += 3 * DAY;
  await row.comeBack();
  expect(mockedRequest).toHaveBeenCalledTimes(1);
});
