/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The recap's one chance for each return to the app (`RecapOpening`). */
import addCameToFrontListener from '@libs/addCameToFrontListener';
import * as ForegroundSync from '@libs/ForegroundSync';
import getPlatform from '@libs/getPlatform';
import * as RecapOpening from '@libs/RecapOpening';
import type {RecapChance, RecapChanceEnd} from '@libs/RecapOpening';
import CONST from '@src/CONST';
import {leaveAppAndComeBack, moveAppTo} from '../../utils/appTrips';

const {SYNC_WAIT} = CONST.MORNING_RECAP;

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));
const mockApp = {isVisible: true, hasFocus: true};
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => mockApp.isVisible,
    hasFocus: () => mockApp.hasFocus,
    onVisibilityChange: () => () => {},
  },
}));

let now = 1_000_000;
const comeToFront = leaveAppAndComeBack;

beforeEach(() => {
  mockApp.isVisible = true;
  mockApp.hasFocus = true;
  jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});

afterEach(() => {
  // Whatever a test left over is taken by the first one.
  comeToFront();
  comeToFront();
  jest.restoreAllMocks();
});

// Has to be the first one here: nothing has come back yet.
it('has a chance at the launch', () => {
  expect(RecapOpening.getChance()).toBe('waiting');
});

it('is over at the first reason, and waits again after the next return', () => {
  RecapOpening.endChance('touch');
  expect(RecapOpening.getChance()).toBe('over');
  comeToFront();
  expect(RecapOpening.getChance()).toBe('waiting');
});

it('stays opened whatever comes after, until the next return', () => {
  RecapOpening.markOpened();
  expect(RecapOpening.hasOpened()).toBe(true);
  RecapOpening.endChance('touch');
  RecapOpening.endChance('background');
  expect(RecapOpening.getChance()).toBe('opened');
  comeToFront();
  expect(RecapOpening.getChance()).toBe('waiting');
  expect(RecapOpening.hasOpened()).toBe(false);
});

it('tells its followers of a change, and only of one', () => {
  const listener = jest.fn();
  const stop = RecapOpening.subscribe(listener);
  RecapOpening.endChance('touch');
  RecapOpening.endChance('touch');
  expect(listener).toHaveBeenCalledTimes(1);
  const before = RecapOpening.getReturnNo();
  comeToFront();
  expect(listener).toHaveBeenCalledTimes(2);
  expect(RecapOpening.getReturnNo()).toBe(before + 1);
  stop();
  RecapOpening.markOpened();
  expect(listener).toHaveBeenCalledTimes(2);
});

describe('what counts as a return', () => {
  let stop: () => void;

  beforeEach(() => {
    // The app's own way to hear of one, on a phone.
    stop = addCameToFrontListener(ForegroundSync.markCameToFront);
  });

  afterEach(() => stop());

  it.each<[string, () => void]>([
    ['opened', () => RecapOpening.markOpened()],
    ['over', () => RecapOpening.endChance('touch')],
  ])(
    'is not Control Center or a system prompt, once it has %s',
    (chance, arrange) => {
      arrange();
      const asked = ForegroundSync.getReturnCount();
      const before = RecapOpening.getReturnNo();
      moveAppTo('inactive', 'active');
      now += 60 * 1000;
      moveAppTo('inactive', 'active');
      // The server is asked anew each time, and the recap stays away.
      expect(ForegroundSync.getReturnCount()).toBe(asked + 2);
      expect(RecapOpening.getChance()).toBe(chance as RecapChance);
      expect(RecapOpening.getReturnNo()).toBe(before);
    },
  );

  it('and takes nothing from a chance that still waits', () => {
    RecapOpening.startCounting();
    now += SYNC_WAIT - 1;
    // Face ID, right after the app came up.
    moveAppTo('inactive', 'active');
    expect(RecapOpening.getChance()).toBe('waiting');
    expect(RecapOpening.isInTime()).toBe(true);
    now += 1;
    expect(RecapOpening.isInTime()).toBe(false);
  });

  it('is another app or the lock screen, however they are reported', () => {
    RecapOpening.markOpened();
    moveAppTo('inactive', 'background');
    expect(RecapOpening.getChance()).toBe('opened');
    moveAppTo('inactive', 'active');
    expect(RecapOpening.getChance()).toBe('waiting');

    // Android has no `inactive`.
    RecapOpening.markOpened();
    moveAppTo('background', 'active');
    expect(RecapOpening.getChance()).toBe('waiting');
  });

  it('does not count a real one twice', () => {
    moveAppTo('inactive', 'background', 'active');
    RecapOpening.markOpened();
    moveAppTo('inactive', 'active');
    expect(RecapOpening.getChance()).toBe('opened');
  });

  it('does not take the launch for one that is still to come', () => {
    // Active before anybody asked to hear of it.
    stop();
    moveAppTo('inactive', 'background', 'active');
    stop = addCameToFrontListener(ForegroundSync.markCameToFront);
    RecapOpening.markOpened();
    moveAppTo('inactive', 'active');
    expect(RecapOpening.getChance()).toBe('opened');
  });

  it('is the focus alone in a browser, which reports nothing else', () => {
    RecapOpening.markOpened();
    ForegroundSync.markCameToFront();
    expect(RecapOpening.getChance()).toBe('opened');
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.WEB);
    ForegroundSync.markCameToFront();
    expect(RecapOpening.getChance()).toBe('waiting');
  });
});

describe('what brings the app to the front', () => {
  it.each<[RecapChanceEnd, 'isVisible' | 'hasFocus']>([
    ['link', 'isVisible'],
    ['notification', 'isVisible'],
    ['touch', 'hasFocus'],
  ])('takes the return that follows (%s)', (reason, missing) => {
    mockApp[missing] = false;
    RecapOpening.endChance(reason);
    now += 200;
    mockApp[missing] = true;
    comeToFront();
    expect(RecapOpening.getChance()).toBe('over');
    // Only that one.
    comeToFront();
    expect(RecapOpening.getChance()).toBe('waiting');
  });

  it('takes it also when the return before is long over', () => {
    RecapOpening.markOpened();
    mockApp.isVisible = false;
    RecapOpening.endChance('notification');
    comeToFront();
    expect(RecapOpening.getChance()).toBe('over');
  });

  it('has nothing to do with a later return, after Notification Center', () => {
    moveAppTo('inactive');
    mockApp.isVisible = false;
    RecapOpening.endChance('notification');
    now += 200;
    mockApp.isVisible = true;
    moveAppTo('active');
    ForegroundSync.markCameToFront();
    // It took the chance that was there.
    expect(RecapOpening.getChance()).toBe('over');
    now += 200;
    comeToFront();
    expect(RecapOpening.getChance()).toBe('waiting');
  });

  it('is forgotten when no return follows soon', () => {
    mockApp.isVisible = false;
    RecapOpening.endChance('link');
    now += SYNC_WAIT;
    comeToFront();
    expect(RecapOpening.getChance()).toBe('waiting');
  });

  it('is not the app going to the background', () => {
    mockApp.isVisible = false;
    RecapOpening.endChance('background');
    comeToFront();
    expect(RecapOpening.getChance()).toBe('waiting');
  });

  it('is not what happens with the app in front', () => {
    RecapOpening.endChance('link');
    comeToFront();
    expect(RecapOpening.getChance()).toBe('waiting');
  });
});

describe('the five seconds', () => {
  it('run from when they are started, and anew for each return', () => {
    comeToFront();
    expect(RecapOpening.isInTime()).toBe(false);
    RecapOpening.startCounting();
    expect(RecapOpening.isInTime()).toBe(true);
    now += SYNC_WAIT - 1;
    expect(RecapOpening.isInTime()).toBe(true);
    now += 1;
    expect(RecapOpening.isInTime()).toBe(false);

    RecapOpening.startCounting();
    comeToFront();
    expect(RecapOpening.isInTime()).toBe(false);
  });

  it('are up when the clock was set back', () => {
    RecapOpening.startCounting();
    now -= 1;
    expect(RecapOpening.isInTime()).toBe(false);
  });
});

describe("the screen of a big release, which shares the recap's chance", () => {
  beforeEach(() => {
    comeToFront();
    RecapOpening.startCounting();
    RecapOpening.setInSight(true);
  });
  afterEach(() => RecapOpening.setInSight(false));

  it('takes it, and the recap has none after it', () => {
    expect(RecapOpening.isOpenToWhatsNew()).toBe(true);
    expect(RecapOpening.startWhatsNew()).toBe(true);
    expect(RecapOpening.getChance()).toBe('opening');
    expect(RecapOpening.isOpenToWhatsNew()).toBe(true);
    RecapOpening.endChance('whatsNew');
    expect(RecapOpening.getChance()).toBe('over');
    expect(RecapOpening.isOpenToWhatsNew()).toBe(false);
    // That's about the recap.
    expect(RecapOpening.hasOpened()).toBe(false);
  });

  it('is not to open before the app is in sight', () => {
    RecapOpening.setInSight(false);
    expect(RecapOpening.isOpenToWhatsNew()).toBe(false);
  });

  it('cannot take what is gone, or come too late', () => {
    RecapOpening.endChance('touch');
    expect(RecapOpening.startWhatsNew()).toBe(false);
    expect(RecapOpening.hasWhatsNewOpened()).toBe(false);

    comeToFront();
    expect(RecapOpening.startWhatsNew()).toBe(false);
    RecapOpening.startCounting();
    now += SYNC_WAIT;
    expect(RecapOpening.startWhatsNew()).toBe(false);
    expect(RecapOpening.getChance()).toBe('waiting');
  });

  it('loses it on its way up to anything but the time', () => {
    RecapOpening.startWhatsNew();
    RecapOpening.endChance('time');
    expect(RecapOpening.getChance()).toBe('opening');
    RecapOpening.endChance('touch');
    expect(RecapOpening.getChance()).toBe('over');
  });

  it('has had this return, also when it was taken away', () => {
    RecapOpening.startWhatsNew();
    RecapOpening.endChance('touch');
    expect(RecapOpening.hasWhatsNewOpened()).toBe(true);
    comeToFront();
    expect(RecapOpening.hasWhatsNewOpened()).toBe(false);
    expect(RecapOpening.getChance()).toBe('waiting');
  });
});
