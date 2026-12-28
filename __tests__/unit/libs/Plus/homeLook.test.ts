/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the app's actions write to it */

/**
 * What our own ads know of Home and the sessions (docs/premium.md, 4.2): it
 * stands still while a session is being opened and while another screen is in
 * front, and is up to date as Home comes back.
 */
import Onyx from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import * as HomeLook from '@libs/Plus/homeLook';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import waitForBatchedUpdates from '../../../utils/waitForBatchedUpdates';

const ME = 'account-a';
const NOW = new Date(2026, 5, 15, 12).getTime();

const LIVE: DrinkingSession = {
  id: 'tonight',
  type: CONST.SESSION.TYPES.LIVE,
  start_time: NOW,
  ongoing: true,
};
const OLD: DrinkingSession = {
  ...LIVE,
  id: 'old',
  end_time: NOW + 1,
  ongoing: false,
};

const onLook = jest.fn();
let wasFirstLookAReturn: boolean;

/** A change in Onyx, all the way through. */
async function change(update: () => unknown): Promise<void> {
  update();
  await waitForBatchedUpdates();
}

const setPlan = (isOn: boolean) =>
  change(() =>
    Onyx.merge(ONYXKEYS.CONFIG, {feature_flags: {KIROKU_PLUS: isOn}}),
  );
const startSession = () =>
  change(() => {
    Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: {tonight: LIVE}});
    Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, LIVE);
  });
const setLoadingText = (text: string | null) =>
  change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, text));

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  HomeLook.start();
  HomeLook.subscribeToLook(onLook);
  // A link opened another screen first.
  HomeLook.leaveHome();
  HomeLook.enterHome();
  wasFirstLookAReturn = HomeLook.isBackOnHome(1000);
});

beforeEach(async () => {
  FeatureFlags.setAccountID(ME);
  HomeLook.enterHome();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {old: OLD}},
  });
  await setPlan(true);
  onLook.mockClear();
});

afterEach(() => {
  HomeLook.leaveHome();
  jest.restoreAllMocks();
});

describe('coming back to Home', () => {
  const at = (ms: number) => jest.mocked(Date.now).mockReturnValue(NOW + ms);

  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  it('takes having been there before, in this run of the app', () => {
    expect(wasFirstLookAReturn).toBe(false);

    at(5000);
    HomeLook.leaveHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(false);
    at(9000);
    HomeLook.enterHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(true);

    // Said again, and later.
    at(9900);
    HomeLook.enterHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(true);
    at(10_000);
    HomeLook.enterHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(false);
  });

  it('is over once they touch anything, until the next time', () => {
    const listener = jest.fn();
    const stop = HomeLook.subscribeToHomeTouch(listener);
    HomeLook.leaveHome();
    // On another screen, so none of Home's business.
    HomeLook.touchHome();
    HomeLook.enterHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(true);
    HomeLook.touchHome();
    HomeLook.touchHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    HomeLook.leaveHome();
    HomeLook.enterHome();
    expect(HomeLook.isBackOnHome(1000)).toBe(true);
    HomeLook.touchHome();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('is over with a menu, which can open without a touch', async () => {
    HomeLook.leaveHome();
    HomeLook.enterHome();
    await change(() =>
      Onyx.merge(ONYXKEYS.MODAL, {willAlertModalBecomeVisible: true}),
    );
    expect(HomeLook.isBackOnHome(1000)).toBe(false);
  });
});

describe('a session that starts', () => {
  it('from Home is only seen once Home is back in front', async () => {
    const before = HomeLook.getLook();
    // In the order the button does it.
    await setLoadingText('Starting');
    await startSession();
    expect(HomeLook.isHeld()).toBe(true);
    HomeLook.leaveHome();
    await setLoadingText(null);
    await change(() =>
      Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {drinks: {[NOW]: {beer: 1}}}),
    );
    expect(HomeLook.isHeld()).toBe(true);
    expect(HomeLook.getLook()).toBe(before);
    expect(onLook).not.toHaveBeenCalled();

    HomeLook.enterHome();
    expect(onLook).toHaveBeenCalledTimes(1);
    expect(HomeLook.isHeld()).toBe(false);
    const {isSessionLive, sessions, visitNo} = HomeLook.getLook();
    expect(isSessionLive).toBe(true);
    expect(Object.keys(sessions ?? {})).toEqual(['old', 'tonight']);
    expect(visitNo).toBe(before.visitNo + 1);
  });

  it('and fails leaves everything as it was', async () => {
    const before = HomeLook.getLook();
    await setLoadingText('Starting');
    await setLoadingText(null);
    expect(HomeLook.isHeld()).toBe(false);
    expect(HomeLook.getLook()).toBe(before);
  });

  it('is seen too once they begin to swipe back to Home', async () => {
    HomeLook.leaveHome();
    HomeLook.peekAtHome();
    expect(onLook).not.toHaveBeenCalled();

    await startSession();
    const {visitNo} = HomeLook.getLook();
    HomeLook.peekAtHome();
    HomeLook.peekAtHome();
    expect(onLook).toHaveBeenCalledTimes(1);
    expect(HomeLook.getLook()).toMatchObject({visitNo, isSessionLive: true});
    // They may let go of it again.
    expect(HomeLook.isHeld()).toBe(true);
  });

  it('somewhere else is seen at once by whoever is on Home', async () => {
    await startSession();
    expect(HomeLook.getLook().isSessionLive).toBe(true);
  });
});

// A friend who might be nearby waits for an answer on Home until then
// (`useNearbyMatches`), which goes by the same.
it('takes a shared session they are leaving for live until it is gone', async () => {
  await startSession();
  await change(() =>
    Onyx.merge(`${ONYXKEYS.COLLECTION.SHARED_SESSION}tonight`, {
      members: {[ME]: {pending_removal: true}},
    } as unknown as SharedSession),
  );
  expect(HomeLook.getLook().isSessionLive).toBe(true);

  await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
  expect(HomeLook.getLook().isSessionLive).toBe(false);
});

it('leaves out a session that was just deleted, and the page with the undo', async () => {
  expect(HomeLook.getLook().isModalOpen).toBe(false);
  await change(() =>
    Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, {
      userID: ME,
      sessionId: 'old',
      sessionName: 'Old',
      runID: 'run',
    }),
  );
  expect(HomeLook.getLook()).toMatchObject({sessions: {}, isModalOpen: true});
});

it('listens to nothing with the plan off', async () => {
  expect(HomeLook.getLook().isRead).toBe(true);
  await setPlan(false);
  const {isRead, sessions} = HomeLook.getLook();
  expect({isRead, sessions}).toEqual({isRead: false, sessions: undefined});
  onLook.mockClear();
  await startSession();
  expect(onLook).not.toHaveBeenCalled();

  await setPlan(true);
  expect(HomeLook.getLook()).toMatchObject({isRead: true, isSessionLive: true});
});
