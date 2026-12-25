/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not actual call sites */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test asserts on the mocked Onyx, it isn't app code */

/** What the app writes down about Kiroku Plus on this device. */
import Onyx from 'react-native-onyx';
import resolvePlan from '@libs/Plus/resolvePlan';
import * as Plus from '@userActions/Plus';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusLab} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    merge: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));

jest.mock('@src/CONFIG', () => ({
  __esModule: true,
  default: {IS_IN_PRODUCTION: false, IS_IN_ADHOC: false},
}));

const config = CONFIG as {IS_IN_PRODUCTION: boolean};

// Taken here, before `beforeEach` forgets the calls made on import.
const lab = jest
  .mocked(Onyx.connectWithoutView)
  .mock.calls.map(([connection]) => connection)
  .find(({key}) => key === ONYXKEYS.PLUS_LAB);
const setLab = (value: PlusLab | undefined) =>
  (lab?.callback as (value: PlusLab | undefined) => void)(value);

const NOW = new Date(2026, 5, 15, 12).getTime();
const plan = resolvePlan(undefined, false);

beforeEach(() => {
  jest.clearAllMocks();
  config.IS_IN_PRODUCTION = false;
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  setLab(undefined);
  jest.restoreAllMocks();
});

describe('the moment after a finished session', () => {
  it('is written down with its time, in place of the last one', () => {
    Plus.armMoment();
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_NUDGES, {
      momentAt: NOW,
    });
    Plus.dropMoment();
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_NUDGES, {
      momentAt: null,
    });
  });

  it('has the date a tester pretends it is', () => {
    setLab({dayOffset: 10});
    Plus.armMoment();
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_NUDGES, {
      momentAt: NOW + 10 * 24 * 60 * 60 * 1000,
    });
  });
});

describe('coming back to Home', () => {
  const at = (ms: number) => jest.mocked(Date.now).mockReturnValue(NOW + ms);

  it('takes having been there before, in this run of the app', () => {
    // A link opened another screen first.
    Plus.leaveHome();
    Plus.enterHome();
    expect(Plus.isBackOnHome(1000)).toBe(false);

    at(5000);
    Plus.leaveHome();
    expect(Plus.isBackOnHome(1000)).toBe(false);
    at(9000);
    Plus.enterHome();
    expect(Plus.isBackOnHome(1000)).toBe(true);

    // The other places on Home say it too, and later.
    at(9900);
    Plus.enterHome();
    expect(Plus.isBackOnHome(1000)).toBe(true);
    at(10_000);
    Plus.enterHome();
    expect(Plus.isBackOnHome(1000)).toBe(false);
  });
});

describe('the page over Home', () => {
  it('tells whoever listens when it comes and goes', () => {
    const listener = jest.fn();
    const stop = Plus.subscribeToFullScreen(listener);
    Plus.setFullScreenUp(true);
    Plus.setFullScreenUp(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(Plus.getIsFullScreenUp()).toBe(true);
    stop();
    Plus.setFullScreenUp(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('the history of the ads', () => {
  it('gets one that came up, once', () => {
    Plus.recordShown('HOME_CARD', 'coin', {history: undefined, now: NOW, plan});
    expect(Onyx.merge).toHaveBeenCalledWith(ONYXKEYS.PLUS_NUDGES, {
      adsSeen: {coin: NOW},
      surfaces: {
        HOME_CARD: {lastShownAt: NOW, lastAd: 'coin', shownAt: [NOW]},
      },
    });
    Plus.recordShown('HOME_CARD', 'coin', {
      history: {surfaces: {HOME_CARD: {lastShownAt: NOW}}},
      now: NOW + 1000,
      plan,
    });
    expect(Onyx.merge).toHaveBeenCalledTimes(1);
  });

  it('gets what was done with it', () => {
    Plus.recordDismissed('FEED_CARD', undefined, NOW);
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_NUDGES, {
      surfaces: {FEED_CARD: {lastAnsweredAt: NOW, dismissals: 1}},
    });
    Plus.recordOpened('FEED_CARD', NOW);
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_NUDGES, {
      surfaces: {FEED_CARD: {lastAnsweredAt: NOW, dismissals: 0}},
    });
  });
});

describe('the lab', () => {
  const useEverything = () => {
    Plus.PlusLab.setPlan('on');
    Plus.PlusLab.setIdentity('plus');
    Plus.PlusLab.setBalance('B');
    Plus.PlusLab.setLevel('pushy');
    Plus.PlusLab.setTreatment('OWN_CREWS', 'free');
    Plus.PlusLab.setDayOffset(3);
    Plus.PlusLab.setStore({isOn: false});
    Plus.PlusLab.showNudge('HOME_CARD', 'coin');
    Plus.PlusLab.clearNudge();
    Plus.PlusLab.resetNudges();
    Plus.PlusLab.reset();
  };

  it('writes what was picked, and null for how it really is', () => {
    Plus.PlusLab.setTreatment('OWN_CREWS', 'free');
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_LAB, {
      treatments: {OWN_CREWS: 'free'},
    });
    Plus.PlusLab.setPlan(null);
    expect(Onyx.merge).toHaveBeenLastCalledWith(ONYXKEYS.PLUS_LAB, {
      plan: null,
    });
  });

  it('forgets what was bought in the pretend store with the store', () => {
    Plus.PlusLab.setStore({price: '1 Kč'});
    expect(Onyx.set).not.toHaveBeenCalled();
    Plus.PlusLab.setStore({isOn: false});
    expect(Onyx.set).toHaveBeenCalledWith(ONYXKEYS.PLUS_STORE_STATE, null);
  });

  it('writes nothing at all in a build for the stores', () => {
    config.IS_IN_PRODUCTION = true;
    useEverything();
    expect(Onyx.merge).not.toHaveBeenCalled();
    expect(Onyx.set).not.toHaveBeenCalled();
  });
});
