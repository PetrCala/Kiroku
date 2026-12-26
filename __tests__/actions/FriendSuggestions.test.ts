/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and RTDB-shaped fields are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds and reads Onyx directly */

/**
 * Friend suggestions through the real read and write pipeline against real Onyx,
 * with only HTTP stubbed: what an answer may bring back, and what it may not.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DataVisibility,
  FriendsMetadata,
  FriendSuggestions as Suggestions,
  FriendSuggestionsPacing,
  PrivacyMetadata,
  UserDataList,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type OnyxTypesResponse from '@src/types/onyx/Response';
import type * as FriendSuggestionsActions from '@userActions/FriendSuggestions';
import type * as PrivacyActions from '@userActions/Privacy';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn<Promise<unknown>, [string, Record<string, unknown>]>();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>) =>
      mockXhr(command, data),
    cancelPendingRequests: jest.fn(),
  },
}));

let mockUserID: string | undefined;
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: mockUserID ? {uid: mockUserID} : null,
  }),
}));
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));
const mockAskForPush = jest.fn();
jest.mock('@libs/Notification/PushNotification', () => ({
  __esModule: true,
  default: {requestPromptIfNeeded: () => mockAskForPush() as unknown},
}));

const FriendSuggestions = jest.requireActual<typeof FriendSuggestionsActions>(
  '@userActions/FriendSuggestions',
);
const Privacy = jest.requireActual<typeof PrivacyActions>(
  '@userActions/Privacy',
);

const {OPEN_FRIEND_SUGGESTIONS} = READ_COMMANDS;
const {
  DISMISS_FRIEND_SUGGESTION,
  SET_FRIEND_SUGGESTIONS_ENABLED,
  SET_HIDE_FROM_SUGGESTIONS,
  SNOOZE_FRIEND_SUGGESTIONS,
} = WRITE_COMMANDS;

const DAY = 24 * 60 * 60 * 1000;
const RETRY = CONST.FRIEND_SUGGESTIONS.READ_RETRY_INTERVAL;

const item = (rank: number) => ({
  rank,
  mutual_friend_count: 1,
  mutual_friend_ids: ['ann'],
});
const answerWith = (value: Suggestions | null) => ({
  jsonCode: 200,
  onyxData: [
    {onyxMethod: 'set', key: ONYXKEYS.FRIEND_SUGGESTIONS, value},
    {
      onyxMethod: 'merge',
      key: ONYXKEYS.USER_DATA_LIST,
      value: {cat: {profile: {display_name: 'Cat'}}},
    },
  ],
});
const ANSWER = answerWith({
  items: {cat: item(0), dan: item(1)},
  fetched_at: 1000,
});

/** What each command answers. Anything else answers with nothing to store. */
let answers: Record<string, () => Promise<unknown>>;

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop -- one tick after another
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this test doesn't have
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}
const stored = () => readOnyx<Suggestions>(ONYXKEYS.FRIEND_SUGGESTIONS);
const metadata = () => readOnyx<PrivacyMetadata>(ONYXKEYS.PRIVACY_METADATA);

const sent = (command: string) =>
  mockXhr.mock.calls
    .filter(([name]) => name === command)
    .map(([, data]) => data);

/** A request that answers when it's told to. */
function holdAnswer(command: string, response: unknown): () => void {
  let release: () => void = () => {};
  answers[command] = () =>
    new Promise(resolve => {
      release = () => resolve(response);
    });
  return () => release();
}

const refuse = (status: string) => () =>
  Promise.reject(new HttpsError({message: 'Refused', status}));

let clock = Date.UTC(2026, 11, 26, 12);
// What this launch remembers about its reads goes by the account, so each test
// has one of its own.
let accounts = 0;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  accounts++;
  mockUserID = `me-${accounts}`;
  clock += DAY;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  answers = {[OPEN_FRIEND_SUGGESTIONS]: () => Promise.resolve(ANSWER)};
  mockXhr
    .mockReset()
    .mockImplementation(command =>
      (
        answers[command] ??
        (() => Promise.resolve({jsonCode: 200, onyxData: []}))
      )(),
    );
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.NETWORK]: {isOffline: false},
  });
  await settle();
});
afterEach(() => jest.restoreAllMocks());

describe('reading', () => {
  it('stores who is suggested, with their profiles', async () => {
    await FriendSuggestions.readFriendSuggestions(false);
    await settle();

    expect(Object.keys((await stored())?.items ?? {})).toEqual(['cat', 'dan']);
    expect(
      (await readOnyx<UserDataList>(ONYXKEYS.USER_DATA_LIST))?.cat?.profile
        ?.display_name,
    ).toBe('Cat');
  });

  it('asks once at a time', async () => {
    const answer = holdAnswer(OPEN_FRIEND_SUGGESTIONS, ANSWER);
    const reads = [
      FriendSuggestions.readFriendSuggestions(false),
      FriendSuggestions.readFriendSuggestions(false),
    ];
    await settle();
    answer();
    await Promise.all(reads);

    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(1);
  });

  it.each([
    ['a refusal', refuse('500')],
    ['no answer', () => Promise.reject(new Error('Failed to fetch'))],
  ])('waits a while after %s', async (_what, fail) => {
    answers[OPEN_FRIEND_SUGGESTIONS] = fail;
    await FriendSuggestions.readFriendSuggestions(false);
    clock += RETRY - 1;
    await FriendSuggestions.readFriendSuggestions(false);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(1);

    clock += 1;
    await FriendSuggestions.readFriendSuggestions(false);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(2);
  });

  // With the phone's clock days off, no answer ever looks like today's.
  it('doesn’t ask again right after an answer either', async () => {
    await FriendSuggestions.readFriendSuggestions(false);
    await FriendSuggestions.readFriendSuggestions(true);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(1);
  });

  it('asks at once when the answer was forgotten', async () => {
    await FriendSuggestions.readFriendSuggestions(false);
    await FriendSuggestions.readFriendSuggestions(false);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(2);
  });

  it('asks for another account, whatever became of the last one’s read', async () => {
    await FriendSuggestions.readFriendSuggestions(false);
    mockUserID = 'somebody-else';
    await FriendSuggestions.readFriendSuggestions(true);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(2);
  });

  it('doesn’t ask without an account', async () => {
    mockUserID = undefined;
    await FriendSuggestions.readFriendSuggestions(false);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(0);
  });

  it('waits for the queue, which decides the answer', async () => {
    const answerWrite = holdAnswer(DISMISS_FRIEND_SUGGESTION, {
      jsonCode: 200,
      onyxData: [],
    });
    FriendSuggestions.dismissSuggestedPerson('cat');
    await settle();
    const read = FriendSuggestions.readFriendSuggestions(false);
    await settle();
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(0);

    answerWrite();
    await read;
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(1);
  });

  it('is dropped for an account that signed out while it waited', async () => {
    const answerWrite = holdAnswer(DISMISS_FRIEND_SUGGESTION, {
      jsonCode: 200,
      onyxData: [],
    });
    FriendSuggestions.dismissSuggestedPerson('cat');
    await settle();
    const read = FriendSuggestions.readFriendSuggestions(false);
    mockUserID = 'somebody-else';
    answerWrite();
    await read;
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(0);
  });
});

describe('what the user does while an answer is on its way', () => {
  it.each<[string, () => void, (value: Suggestions | undefined) => void]>([
    [
      'a dismissal',
      () => FriendSuggestions.dismissSuggestedPerson('cat'),
      value => expect(Object.keys(value?.items ?? {})).toEqual(['dan']),
    ],
    [
      'hiding the row',
      () => FriendSuggestions.snoozeFriendSuggestions(),
      value => {
        expect(value?.items).toBeUndefined();
        expect(value?.snoozed_until).toBe(clock + 30 * DAY);
      },
    ],
  ])('%s holds, sent or not', async (_what, act, check) => {
    // Sent, and answered before the read is.
    const answer = holdAnswer(OPEN_FRIEND_SUGGESTIONS, ANSWER);
    const read = FriendSuggestions.readFriendSuggestions(false);
    await settle();
    act();
    await settle();
    answer();
    await read;
    await settle();
    check(await stored());

    // Still in the queue when an answer lands that no read here waited for.
    await Onyx.clear();
    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
    await settle();
    act();
    await settle();
    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: 0,
      previousUpdateID: 0,
      request: {
        command: OPEN_FRIEND_SUGGESTIONS,
        data: {
          apiRequestType: CONST.API_REQUEST_TYPE.MAKE_REQUEST_WITH_SIDE_EFFECTS,
        },
      },
      response: ANSWER as OnyxTypesResponse,
    });
    await settle();
    check(await stored());
  });

  // The server leaves out whoever has been asked, and their card is to stay.
  it.each([
    ['leaves them out', {dan: item(1)}],
    ['still has them', {cat: item(4), dan: item(1)}],
  ])('somebody asked stays, when the answer %s', async (_what, items) => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
      items: {cat: item(0)},
      fetched_at: 1000,
    });
    const answer = holdAnswer(
      OPEN_FRIEND_SUGGESTIONS,
      answerWith({items, fetched_at: 2000}),
    );
    const read = FriendSuggestions.readFriendSuggestions(true);
    await settle();
    FriendSuggestions.askSuggestedPerson('cat', item(0));
    await settle();
    answer();
    await read;
    await settle();

    expect(await stored()).toEqual({
      items: {cat: {...item(0), is_asked: true}, dan: item(1)},
      fetched_at: 2000,
    });
  });

  // The read waits for the queue, and so for that very request.
  it('somebody asked stays, when the read hadn’t gone out yet', async () => {
    const answerWrite = holdAnswer(DISMISS_FRIEND_SUGGESTION, {
      jsonCode: 200,
      onyxData: [],
    });
    answers[OPEN_FRIEND_SUGGESTIONS] = () =>
      Promise.resolve(answerWith({items: {dan: item(1)}, fetched_at: 2000}));
    FriendSuggestions.dismissSuggestedPerson('eve');
    await settle();
    const read = FriendSuggestions.readFriendSuggestions(true);
    FriendSuggestions.askSuggestedPerson('cat', item(0));
    await settle();
    answerWrite();
    await read;
    await settle();

    expect(sent(WRITE_COMMANDS.SEND_FRIEND_REQUEST)).toHaveLength(1);
    expect((await stored())?.items?.cat).toEqual({...item(0), is_asked: true});
  });

  it('switching off holds, and so does switching on again', async () => {
    const answerOff = holdAnswer(OPEN_FRIEND_SUGGESTIONS, ANSWER);
    const first = FriendSuggestions.readFriendSuggestions(false);
    await settle();
    Privacy.setFriendSuggestionsEnabled(false, undefined);
    await settle();
    answerOff();
    await first;
    await settle();
    expect(await stored()).toEqual({is_off: true, fetched_at: 1000});

    clock += RETRY;
    const answerOn = holdAnswer(
      OPEN_FRIEND_SUGGESTIONS,
      answerWith({is_off: true, fetched_at: 2000}),
    );
    const second = FriendSuggestions.readFriendSuggestions(true);
    await settle();
    Privacy.setFriendSuggestionsEnabled(true, undefined);
    await settle();
    answerOn();
    await second;
    await settle();
    expect((await stored())?.is_off).toBeUndefined();
    // So that Home asks again: this answer had nobody.
    expect((await stored())?.fetched_at).toBeUndefined();
  });

  // The refusal has put the switch back, and that's how it's to stay.
  it.each([
    ['off', false, undefined],
    ['on', true, true],
  ])(
    'switching %s doesn’t hold when the server refuses',
    async (_what, isEnabled, isOff) => {
      await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
        ...(isOff ? {is_off: true} : {items: {cat: item(0)}}),
        fetched_at: 1000,
      });
      answers[SET_FRIEND_SUGGESTIONS_ENABLED] = refuse('403');
      const answer = holdAnswer(
        OPEN_FRIEND_SUGGESTIONS,
        answerWith({
          ...(isOff ? {is_off: true} : {items: {dan: item(0)}}),
          fetched_at: 2000,
        }),
      );
      const read = FriendSuggestions.readFriendSuggestions(true);
      await settle();
      Privacy.setFriendSuggestionsEnabled(isEnabled, undefined);
      // What else was done meanwhile does.
      FriendSuggestions.dismissSuggestedPerson('eve');
      FriendSuggestions.askSuggestedPerson('cat', item(1));
      await settle();
      // Said and dismissed before the answer is here.
      expect((await metadata())?.friendSuggestions?.errors).toBeTruthy();
      Privacy.clearFriendSuggestionsError();
      await settle();
      answer();
      await read;
      await settle();

      expect((await stored())?.is_off).toBe(isOff);
      expect((await stored())?.fetched_at).toBe(2000);
      expect((await stored())?.items?.cat?.is_asked).toBe(true);
    },
  );

  it('only the change that was refused is given up', async () => {
    const answer = holdAnswer(OPEN_FRIEND_SUGGESTIONS, ANSWER);
    const read = FriendSuggestions.readFriendSuggestions(false);
    await settle();
    Privacy.setFriendSuggestionsEnabled(false, undefined);
    await settle();
    clock += 1000;
    answers[SET_FRIEND_SUGGESTIONS_ENABLED] = refuse('403');
    Privacy.setFriendSuggestionsEnabled(
      true,
      (await metadata())?.friendSuggestions,
    );
    await settle();
    answer();
    await read;
    await settle();
    expect(await stored()).toEqual({is_off: true, fetched_at: 1000});
  });

  it('stays with the account that did it', async () => {
    // `HttpUtils` keeps the answer itself from the next account.
    const answer = holdAnswer(OPEN_FRIEND_SUGGESTIONS, undefined);
    const read = FriendSuggestions.readFriendSuggestions(false);
    await settle();
    FriendSuggestions.snoozeFriendSuggestions();
    await settle();
    mockUserID = 'somebody-else';
    await Onyx.clear();
    answer();
    await read;
    await settle();
    expect(await stored()).toBeUndefined();
  });

  it('doesn’t reach over into the next day’s answer', async () => {
    await FriendSuggestions.readFriendSuggestions(false);
    FriendSuggestions.snoozeFriendSuggestions();
    await settle();
    clock += 31 * DAY;
    await FriendSuggestions.readFriendSuggestions(true);
    await settle();
    expect((await stored())?.snoozed_until).toBeUndefined();
    expect(Object.keys((await stored())?.items ?? {})).toEqual(['cat', 'dan']);
  });
});

describe('the row’s buttons', () => {
  beforeEach(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.FRIEND_SUGGESTIONS]: {
        items: {cat: item(0), dan: item(1)},
        fetched_at: clock,
      },
    });
  });

  it('ask somebody, and remember that it was from here', async () => {
    FriendSuggestions.askSuggestedPerson('cat', item(0));
    await settle();

    expect(sent(WRITE_COMMANDS.SEND_FRIEND_REQUEST)).toEqual([
      expect.objectContaining({toUserId: 'cat'}),
    ]);
    expect((await stored())?.items?.cat).toEqual({...item(0), is_asked: true});
    expect((await stored())?.items?.dan).toEqual(item(1));
    expect(
      (await readOnyx<UserDataList>(ONYXKEYS.USER_DATA_LIST))?.[
        mockUserID ?? ''
      ]?.friend_requests,
    ).toEqual({cat: 'sent'});
  });

  it('keep a refused request and say so', async () => {
    answers[WRITE_COMMANDS.SEND_FRIEND_REQUEST] = refuse('403');
    FriendSuggestions.askSuggestedPerson('cat', item(0));
    await settle();

    expect((await stored())?.items?.cat?.is_asked).toBe(true);
    expect(
      Object.keys(
        (await readOnyx<FriendsMetadata>(ONYXKEYS.FRIENDS_METADATA))?.cat
          ?.errors ?? {},
      ),
    ).toHaveLength(1);
  });

  it('don’t bring a dismissed person back when the server refuses', async () => {
    answers[DISMISS_FRIEND_SUGGESTION] = refuse('403');
    FriendSuggestions.dismissSuggestedPerson('cat');
    await settle();

    expect(sent(DISMISS_FRIEND_SUGGESTION)).toEqual([
      expect.objectContaining({userId: 'cat'}),
    ]);
    expect(Object.keys((await stored())?.items ?? {})).toEqual(['dan']);
  });

  it('hide the row even when the server refuses', async () => {
    answers[SNOOZE_FRIEND_SUGGESTIONS] = refuse('403');
    FriendSuggestions.snoozeFriendSuggestions();
    await settle();

    expect(sent(SNOOZE_FRIEND_SUGGESTIONS)).toHaveLength(1);
    expect((await stored())?.items).toBeUndefined();
    expect((await stored())?.snoozed_until).toBe(clock + 30 * DAY);
  });
});

describe('the switches in Privacy', () => {
  const switchTo = async (isEnabled: boolean) => {
    Privacy.setFriendSuggestionsEnabled(
      isEnabled,
      (await metadata())?.friendSuggestions,
    );
    await settle();
  };

  it('off empties the row, on makes Home ask again', async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
      items: {cat: item(0)},
      fetched_at: clock,
      snoozed_until: clock + DAY,
    });
    await switchTo(false);
    expect(sent(SET_FRIEND_SUGGESTIONS_ENABLED)).toEqual([
      expect.objectContaining({enabled: false}),
    ]);
    expect((await stored())?.is_off).toBe(true);
    expect((await stored())?.items).toBeUndefined();

    await switchTo(true);
    expect((await stored())?.is_off).toBeUndefined();
    expect((await stored())?.snoozed_until).toBeUndefined();
    expect((await stored())?.fetched_at).toBeUndefined();
  });

  it('go back and say why when the server refuses', async () => {
    answers[SET_FRIEND_SUGGESTIONS_ENABLED] = refuse('403');
    answers[SET_HIDE_FROM_SUGGESTIONS] = refuse('403');
    await switchTo(false);
    Privacy.setHideFromSuggestions(true, undefined);
    await settle();

    expect((await stored())?.is_off).toBeUndefined();
    expect(
      (await readOnyx<DataVisibility>(ONYXKEYS.DATA_VISIBILITY))
        ?.hide_from_suggestions,
    ).toBeUndefined();
    expect((await metadata())?.friendSuggestions?.errors).toBeTruthy();
    expect((await metadata())?.hideFromSuggestions?.errors).toBeTruthy();

    Privacy.clearFriendSuggestionsError();
    Privacy.clearHideFromSuggestionsError();
    await settle();
    expect((await metadata())?.friendSuggestions?.errors).toBeUndefined();
    expect((await metadata())?.hideFromSuggestions?.errors).toBeUndefined();
  });

  it('keep the user out of other people’s rows', async () => {
    await Onyx.set(ONYXKEYS.DATA_VISIBILITY, {hide_from_all: true});
    Privacy.setHideFromSuggestions(true, undefined);
    await settle();

    expect(sent(SET_HIDE_FROM_SUGGESTIONS)).toEqual([
      expect.objectContaining({hidden: true}),
    ]);
    expect(await readOnyx<DataVisibility>(ONYXKEYS.DATA_VISIBILITY)).toEqual({
      hide_from_all: true,
      hide_from_suggestions: true,
    });
  });
});

describe('the count of days', () => {
  const pacing = () =>
    readOnyx<FriendSuggestionsPacing>(ONYXKEYS.FRIEND_SUGGESTIONS_PACING);
  const today = '2026-12-26' as DateString;

  it('goes up when the row is seen and starts again when it’s used', async () => {
    FriendSuggestions.countSuggestionsShown(
      {untouched_days: 2, last_day: '2026-12-25'},
      today,
    );
    await settle();
    expect(await pacing()).toEqual({untouched_days: 3, last_day: today});

    FriendSuggestions.recordSuggestionsUse(await pacing(), today);
    await settle();
    expect(await pacing()).toEqual({untouched_days: 0, last_day: today});
  });

  it('isn’t written again when nothing changes', () => {
    const write = jest.spyOn(Onyx, 'set');
    FriendSuggestions.countSuggestionsShown(
      {untouched_days: 1, last_day: today},
      today,
    );
    FriendSuggestions.recordSuggestionsUse(
      {untouched_days: 0, last_day: today},
      today,
    );
    expect(write).not.toHaveBeenCalled();
  });
});

describe('the routes', () => {
  it.each([
    [OPEN_FRIEND_SUGGESTIONS, 'get', '/v1/friends/suggestions'],
    [DISMISS_FRIEND_SUGGESTION, 'post', '/v1/friends/suggestions/dismiss'],
    [SNOOZE_FRIEND_SUGGESTIONS, 'post', '/v1/friends/suggestions/snooze'],
    [SET_FRIEND_SUGGESTIONS_ENABLED, 'post', '/v1/friends/suggestions/enabled'],
    [SET_HIDE_FROM_SUGGESTIONS, 'post', '/v1/privacy/suggestions'],
  ] as const)('%s', (command, method, path) => {
    expect(getKirokuRoute(command)).toMatchObject({method, path});
  });
});

// Last: from here on this launch takes the server for one without the routes.
describe('a server without the routes', () => {
  it('has nobody to suggest, and isn’t asked again', async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
      items: {cat: item(0)},
      fetched_at: 1000,
    });
    answers[OPEN_FRIEND_SUGGESTIONS] = refuse('404');
    await FriendSuggestions.readFriendSuggestions(true);
    await settle();
    expect(await stored()).toBeUndefined();

    clock += 2 * DAY;
    await FriendSuggestions.readFriendSuggestions(false);
    mockUserID = 'somebody-else';
    await FriendSuggestions.readFriendSuggestions(false);
    expect(sent(OPEN_FRIEND_SUGGESTIONS)).toHaveLength(1);
  });
});
