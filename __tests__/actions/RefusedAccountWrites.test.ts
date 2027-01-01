/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and RTDB-shaped fields are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds and reads Onyx directly */

/**
 * What the account and settings actions leave behind when the server refuses
 * the change: the old value, and a record for the user to be told about it, or
 * none when the app made the change on its own. Real write pipeline (API.write
 * -> SequentialQueue -> PersistedRequests -> middleware) and real Onyx, with
 * only HTTP stubbed.
 */
import type {User as FirebaseUser} from 'firebase/auth';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import * as Feedback from '@userActions/Feedback';
import * as Preferences from '@userActions/Preferences';
import * as User from '@userActions/User';
import * as UserData from '@userActions/UserData';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Preferences as PreferencesType,
  RefusedWriteList,
  SessionColorPalette,
  UserDataList,
} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));
jest.mock('firebase/auth', () => ({
  updateProfile: jest.fn(() => Promise.resolve()),
}));
// Its native modules don't load here.
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: {}}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

// A failed request triggers a connectivity recheck.
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));

const ME = 'user-1';
const user = {uid: ME} as FirebaseUser;

const accepted = () => Promise.resolve({jsonCode: 200, onyxData: []});
const refused = () =>
  Promise.reject(new HttpsError({message: 'Bad Request', status: '400'}));
const failed = () => Promise.reject(new Error('Failed to fetch'));

/** What the server says to the requests, in the order they arrive. */
function answer(...answers: Array<() => Promise<unknown>>) {
  mockXhr.mockReset();
  answers.forEach(one => mockXhr.mockImplementationOnce(one));
}

// Flush microtasks and a few macrotask ticks so real Onyx writes and the
// SequentialQueue settle (jsdom lacks setImmediate, so avoid it).
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

async function setOffline(isOffline: boolean) {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

function read<T>(key: OnyxKey): Promise<T | undefined> {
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

const preferences = () => read<PreferencesType>(ONYXKEYS.PREFERENCES);
const myData = async () =>
  (await read<UserDataList>(ONYXKEYS.USER_DATA_LIST))?.[ME];
/** What the user will be told. */
const told = async () =>
  Object.values(
    (await read<RefusedWriteList>(ONYXKEYS.REFUSED_WRITES)) ?? {},
  ).map(({error}) => error);

const palette = (colour: string): SessionColorPalette => ({
  green: colour,
  yellow: colour,
  orange: colour,
  red: colour,
  black: colour,
});

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  answer();
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {
        profile: {
          first_name: 'Old',
          last_name: 'Name',
          display_name: 'old name',
          photo_url: '',
          username_chosen: true,
        },
        timezone: {selected: 'Europe/Prague', automatic: true},
      },
    } as unknown as UserDataList,
  });
  await setOffline(false);
});

describe('a preference', () => {
  it('goes back, with the others left alone, and the user is told', async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, {
      first_day_of_week: 'Monday',
      crash_reporting_enabled: true,
    });
    await setOffline(true);
    Preferences.updatePreferences({crash_reporting_enabled: false});
    await settle();
    expect((await preferences())?.crash_reporting_enabled).toBe(false);

    answer(refused);
    await setOffline(false);

    expect(await preferences()).toEqual({
      first_day_of_week: 'Monday',
      crash_reporting_enabled: true,
    });
    expect(await told()).toEqual([ERRORS.USER.PREFERENCES_UPDATE_FAILED]);
  });

  it('is gone again when it was not set before', async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, {first_day_of_week: 'Monday'});
    answer(refused);
    Preferences.updatePreferences({
      theme: CONST.THEME.DARK,
      locale: CONST.LOCALES.CS_CZ,
      session_color_palette: palette('#111111'),
    });
    await settle();

    expect(await preferences()).toEqual({first_day_of_week: 'Monday'});
    expect(await read(ONYXKEYS.PREFERRED_THEME)).toBeUndefined();
    expect(await read(ONYXKEYS.NVP_PREFERRED_LOCALE)).toBeUndefined();
  });

  it('goes back under its own key too when it has one', async () => {
    await Onyx.multiSet({
      [ONYXKEYS.PREFERENCES]: {theme: 'light', locale: 'en'},
      [ONYXKEYS.PREFERRED_THEME]: CONST.THEME.LIGHT,
      [ONYXKEYS.NVP_PREFERRED_LOCALE]: CONST.LOCALES.EN,
    });
    answer(refused, refused);
    Preferences.updateTheme(CONST.THEME.DARK);
    Preferences.updatePreferences({locale: CONST.LOCALES.CS_CZ});
    await settle();

    expect(await preferences()).toEqual({theme: 'light', locale: 'en'});
    expect(await read(ONYXKEYS.PREFERRED_THEME)).toBe(CONST.THEME.LIGHT);
    expect(await read(ONYXKEYS.NVP_PREFERRED_LOCALE)).toBe(CONST.LOCALES.EN);
  });

  it('loses the keys that only the refused change had', async () => {
    const before = {drinks_to_units: {beer: 1, wine: 1}};
    await Onyx.merge(ONYXKEYS.PREFERENCES, before);
    answer(refused);
    Preferences.updatePreferences({
      drinks_to_units: {
        beer: 2,
        wine: 1,
        cocktail: 3,
      } as unknown as PreferencesType['drinks_to_units'],
    });
    await settle();

    expect(await preferences()).toEqual(before);
  });
});

describe('two changes of the same preference made offline', () => {
  const first = palette('#111111');
  const second = palette('#222222');

  async function changeTwice(before: Partial<PreferencesType>) {
    await Onyx.merge(ONYXKEYS.PREFERENCES, before);
    await setOffline(true);
    Preferences.updatePreferences({session_color_palette: first});
    await settle();
    Preferences.updatePreferences({session_color_palette: second});
    await settle();
  }

  it.each([
    ['the value before both', {session_color_palette: palette('#000000')}],
    ['no value', {first_day_of_week: 'Monday'}],
  ])('end on %s when both are refused', async (_, before) => {
    await changeTwice(before);
    answer(refused, refused);
    await setOffline(false);

    expect(await preferences()).toEqual(before);
  });

  it('end on the second when only the first is refused', async () => {
    await changeTwice({session_color_palette: palette('#000000')});
    answer(refused, accepted);
    await setOffline(false);

    expect((await preferences())?.session_color_palette).toEqual(second);
    expect(await told()).toEqual([ERRORS.USER.PREFERENCES_UPDATE_FAILED]);
  });

  it('end on the first when only the second is refused', async () => {
    await changeTwice({session_color_palette: palette('#000000')});
    answer(accepted, refused);
    await setOffline(false);

    expect((await preferences())?.session_color_palette).toEqual(first);
  });
});

describe('what the app records on its own', () => {
  it('says nothing, and never brings an answered question back', async () => {
    answer(refused);
    Preferences.updatePreferences(
      {
        default_session_visibility: CONST.SESSION.VISIBILITY.FRIENDS,
        feed_intro_seen_at: 1,
        location_prompt_seen: true,
      },
      {isUserChange: false},
    );
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect(await preferences()).toEqual({
      feed_intro_seen_at: 1,
      location_prompt_seen: true,
    });
    expect(await told()).toEqual([]);
  });
});

describe('the newest release seen', () => {
  const unseen = {first_day_of_week: 'Monday'} as const;
  beforeEach(() => Onyx.merge(ONYXKEYS.PREFERENCES, unseen));

  it('is sent without the build number, and stored at once', async () => {
    answer(accepted);
    await setOffline(true);
    Preferences.markWhatsNewSeen('1.0.8-11');
    await settle();
    expect(await preferences()).toEqual({
      ...unseen,
      whats_new_seen_version: '1.0.8',
    });

    await setOffline(false);
    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect(mockXhr).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({whats_new_seen_version: '1.0.8'}),
    );
    expect(await preferences()).toEqual({
      ...unseen,
      whats_new_seen_version: '1.0.8',
    });
  });

  it('stays when the server refuses it, and nobody is told', async () => {
    answer(refused);
    Preferences.markWhatsNewSeen('1.0.8');
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect(await preferences()).toEqual({
      ...unseen,
      whats_new_seen_version: '1.0.8',
    });
    expect(await told()).toEqual([]);
  });

  it("is the server's own where that is higher", async () => {
    // Another device had a newer version, and this one hadn't heard.
    answer(() =>
      Promise.resolve({
        jsonCode: 200,
        onyxData: [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.PREFERENCES,
            value: {whats_new_seen_version: '1.0.9'},
          },
        ],
      }),
    );
    Preferences.markWhatsNewSeen('1.0.8');
    await settle();

    expect((await preferences())?.whats_new_seen_version).toBe('1.0.9');
  });
});

describe('a name', () => {
  it('goes back to the old legal name', async () => {
    answer(refused);
    User.changeUserName(user, 'New', 'Person');
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect((await myData())?.profile).toMatchObject({
      first_name: 'Old',
      last_name: 'Name',
    });
    expect(await told()).toEqual([ERRORS.USER.NAME_UPDATE_FAILED]);
  });

  it('goes back to the old display name', async () => {
    answer(refused);
    User.changeDisplayName(user, 'new name');
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect((await myData())?.profile.display_name).toBe('old name');
    expect(await told()).toEqual([ERRORS.USER.NICKNAME_UPDATE_FAILED]);
  });

  it('leaves what the server sent in the meantime', async () => {
    await setOffline(true);
    User.changeUserName(user, 'New', 'Person');
    await settle();
    await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
      [ME]: {profile: {photo_url: 'https://example.com/new.jpg'}},
    });
    answer(refused);
    await setOffline(false);

    expect((await myData())?.profile).toEqual({
      first_name: 'Old',
      last_name: 'Name',
      display_name: 'old name',
      photo_url: 'https://example.com/new.jpg',
      username_chosen: true,
    });
  });
});

describe('the username picked in onboarding', () => {
  const profile = async () => (await myData())?.profile;

  beforeEach(async () => {
    await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
      [ME]: {profile: {username_chosen: false}},
    });
  });

  // Taking `username_chosen` back would open the username screen on the spot,
  // over a live session too. The next app open brings it.
  it('goes back once the queued name is refused, and nothing opens', async () => {
    // Offline, so the direct request fails and the name goes to the queue.
    answer(failed);
    await setOffline(true);
    await User.setUsername(user, 'rude name');
    await settle();
    expect(await profile()).toMatchObject({
      display_name: 'rude name',
      username_chosen: true,
    });

    answer(refused);
    await setOffline(false);

    expect(await profile()).toMatchObject({
      display_name: 'old name',
      username_chosen: true,
    });
    expect(await told()).toEqual([ERRORS.USER.USERNAME_UPDATE_FAILED]);
  });
});

describe('the timezone', () => {
  const before = {selected: 'Europe/Prague', automatic: true} as const;

  it('goes back when it was picked by hand', async () => {
    answer(refused);
    UserData.saveSelectedTimezone('Asia/Tokyo');
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect((await myData())?.timezone).toEqual(before);
    expect(await told()).toEqual([ERRORS.USER.TIMEZONE_UPDATE_FAILED]);
  });

  it('goes back when the automatic switch was flipped', async () => {
    answer(refused);
    UserData.updateAutomaticTimezone(
      {selected: 'Europe/Prague', automatic: false},
      {isUserChange: true},
    );
    await settle();

    expect((await myData())?.timezone).toEqual(before);
    expect(await told()).toEqual([ERRORS.USER.TIMEZONE_UPDATE_FAILED]);
  });

  it('goes back without a word when the app updated it', async () => {
    answer(refused);
    UserData.updateAutomaticTimezone({selected: 'Asia/Tokyo', automatic: true});
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect((await myData())?.timezone).toEqual(before);
    expect(await told()).toEqual([]);
  });
});

describe.each([
  [
    'feedback',
    Feedback.submitFeedback,
    ONYXKEYS.FORMS.FEEDBACK_FORM_DRAFT,
    ERRORS.USER.FEEDBACK_SUBMISSION_FAILED,
  ],
  [
    'a bug report',
    Feedback.reportABug,
    ONYXKEYS.FORMS.REPORT_BUG_FORM_DRAFT,
    ERRORS.USER.BUG_SUBMISSION_FAILED,
  ],
])('%s', (_, submit, draftKey, error) => {
  it('is back in the draft of its form when it is refused', async () => {
    await Onyx.merge(draftKey, {text: 'it broke'});
    await setOffline(true);
    submit('it broke');
    await settle();
    expect(await read(draftKey)).toBeUndefined();

    answer(refused);
    await setOffline(false);

    expect(await read(draftKey)).toEqual({text: 'it broke'});
    expect(await told()).toEqual([error]);
  });

  it('leaves no draft when it is sent', async () => {
    await Onyx.merge(draftKey, {text: 'it broke'});
    answer(accepted);
    submit('it broke');
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect(await read(draftKey)).toBeUndefined();
    expect(await told()).toEqual([]);
  });
});
