/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * The real screen: when it has a night to show, what each answer of the save
 * leads to, and what the cross does. What's drawn is in `MorningRecap.test.tsx`
 * and what's written in the action's own tests.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {MorningRecapProps} from '@components/MorningRecap';
import {createDraft, withDrink} from '@libs/MorningRecap';
import type {RecapResult} from '@libs/MorningRecap';
import Navigation from '@libs/Navigation/Navigation';
import MorningRecapScreen from '@screens/MorningRecap/MorningRecapScreen';
import {
  discardRecapDraft,
  finishRecap,
  openRecapDraft,
  takeBackRecapDrink,
} from '@userActions/MorningRecap';
import {navigateToOngoingSessionScreen} from '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, RecapDraft} from '@src/types/onyx';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const {night, now, sessionId, sessions} = SAMPLE_NIGHTS.fiveDrinks;

const mockNow = now;
let mockIsEnabled: boolean;
let mockStored: typeof sessions.stored | undefined;
let mockOnyx: Record<string, unknown>;
let mockHasRead: boolean;
let mockRecap: MorningRecapProps | undefined;
let mockShouldPlay: boolean;
/** Is given what Escape does. */
const mockEscape = jest.fn<void, [() => void]>();

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-onyx', () => ({
  ...jest.requireActual<Record<string, unknown>>('react-native-onyx'),
  __esModule: true,
  useOnyx: (key: string) => [mockOnyx[key], {status: 'loaded'}],
}));
jest.mock('@hooks/useHasReadOnyx', () => ({
  __esModule: true,
  default: () => mockHasRead,
}));
jest.mock('@libs/MorningRecap', () => ({
  ...jest.requireActual<Record<string, unknown>>('@libs/MorningRecap'),
  __esModule: true,
  getRecapNow: () => mockNow,
}));
jest.mock('@userActions/MorningRecap', () => ({
  addRecapDrink: jest.fn(() => 'ok'),
  discardRecapDraft: jest.fn(),
  finishRecap: jest.fn(),
  openRecapDraft: jest.fn(),
  setRecapStep: jest.fn(),
  takeBackRecapDrink: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  navigateToOngoingSessionScreen: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn(), resetToHome: jest.fn()},
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));
jest.mock('@hooks/useMorningRecapEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key, preferredLocale: 'en'}),
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/MorningRecap/useRecapDrinks', () => ({
  __esModule: true,
  default: () => ({drinkKeys: [], drinksToUnits: {}, getDrink: jest.fn()}),
}));
jest.mock('@components/MorningRecap/useRecapOpening', () => ({
  __esModule: true,
  default: ({shouldPlay}: {shouldPlay: boolean}) => {
    mockShouldPlay = shouldPlay;
    return {};
  },
}));
jest.mock('@components/MorningRecap', () => ({
  __esModule: true,
  default: (props: MorningRecapProps) => {
    mockRecap = props;
    return null;
  },
}));
// The frame fades, and then runs what comes after. Here the fade takes 260 ms.
jest.mock('@screens/MorningRecap/MorningRecapFrame', () => {
  const {useEffect} = jest.requireActual<typeof React>('react');
  function Frame({
    exit,
    onEscape,
    children,
  }: {
    exit?: {then: () => void};
    onEscape: () => void;
    children: (size: {width: number; height: number}) => React.ReactNode;
  }) {
    mockEscape(onEscape);
    useEffect(() => {
      const timer = exit && setTimeout(exit.then, 260);
      return () => clearTimeout(timer);
    }, [exit]);
    return children({width: 390, height: 763});
  }
  return {__esModule: true, default: Frame};
});

const HOME = 'home';
const BACK = 'back';
const LIVE_SESSION = 'live session';
let went: string[];

let answer: (result: RecapResult) => Promise<void>;
let fail: () => Promise<void>;

/** Lets the recap fade out. */
const fade = () => act(() => jest.advanceTimersByTime(260));

const EMPTY = createDraft(sessionId);
const WITH_DRINK: RecapDraft = withDrink(EMPTY, {
  id: 'new',
  key: 'beer',
  question: {type: 'after', from: night.start_time},
});

function open(draft: RecapDraft | undefined = EMPTY) {
  mockOnyx[ONYXKEYS.MORNING_RECAP_DRAFT] = draft;
  return render(<MorningRecapScreen />);
}

/** The shown recap. It has to be there. */
function recap(): MorningRecapProps {
  if (!mockRecap) {
    throw new Error('No recap is shown');
  }
  return mockRecap;
}

const save = () => act(() => recap().onSave());
const cross = () => act(() => recap().onClose());

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockStored = sessions.stored;
  mockOnyx = {[ONYXKEYS.ONGOING_SESSION_DATA]: sessions.live};
  mockHasRead = true;
  mockRecap = undefined;
  went = [];
  jest.mocked(Navigation.goBack).mockImplementation(() => {
    went.push(BACK);
  });
  jest.mocked(Navigation.resetToHome).mockImplementation(() => {
    went.push(HOME);
  });
  jest.mocked(Navigation.navigate).mockImplementation(route => {
    went.push(route ?? '');
  });
  jest.mocked(navigateToOngoingSessionScreen).mockImplementation(() => {
    went.push(LIVE_SESSION);
  });
  jest.mocked(finishRecap).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        answer = result => act(async () => resolve(result));
        fail = () => act(async () => reject(new Error('no storage')));
      }),
  );
});

afterEach(() => {
  jest.useRealTimers();
});

describe('opening', () => {
  it('is not found while the recap is off', () => {
    mockIsEnabled = false;
    open();
    expect(screen.getByTestId('not-found')).toBeOnTheScreen();
    expect(mockRecap).toBeUndefined();
  });

  it('waits for what is stored', () => {
    mockHasRead = false;
    const {rerender} = open();
    expect(mockRecap).toBeUndefined();
    expect(went).toEqual([]);
    mockHasRead = true;
    rerender(<MorningRecapScreen />);
    expect(recap().night.id).toBe(sessionId);
  });

  it('can be closed while it waits, which may be for ever', () => {
    mockHasRead = false;
    open();
    fireEvent.press(screen.getByTestId('recap-close'));
    fade();
    expect(went).toEqual([BACK]);
  });

  it('goes Home when there is no night to show', () => {
    mockOnyx = {};
    render(<MorningRecapScreen />);
    expect(mockRecap).toBeUndefined();
    expect(went).toEqual([HOME]);
  });

  it('opens on the night before its draft is stored', () => {
    const {rerender} = render(<MorningRecapScreen />);
    expect(openRecapDraft).toHaveBeenCalledWith(sessionId);
    expect(recap().draft).toBeUndefined();
    expect(recap().plan.drinkCount).toBe(5);
    mockOnyx = {...mockOnyx, [ONYXKEYS.MORNING_RECAP_DRAFT]: EMPTY};
    rerender(<MorningRecapScreen />);
    expect(recap().draft).toBe(EMPTY);
  });

  it('leaves the draft of another session out', () => {
    open(createDraft('another'));
    expect(recap().draft).toBeUndefined();
  });
});

describe('saving', () => {
  it('waits for the answer, keeps the screen, and ends on Home', async () => {
    const {rerender} = open(WITH_DRINK);
    save();
    expect(finishRecap).toHaveBeenCalledWith(WITH_DRINK, {
      shouldEnd: true,
      now,
    });
    expect(recap()).toMatchObject({isSaving: true, isLocked: true});

    // The draft and the live session are gone before the answer comes.
    mockOnyx = {};
    mockStored = {[sessionId]: {...night, ongoing: false}};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toBeUndefined();
    expect(recap().draft).toBe(WITH_DRINK);

    const end = {ts: now.time, isAbout: true};
    await answer({status: 'ended', end});
    expect(recap().ended).toBeUndefined();
    // A drink from elsewhere may have moved it during the save.
    expect(recap().savedEnd).toBe(end);
    expect(recap().draft).toBe(WITH_DRINK);
    expect(went).toEqual([]);
    fade();
    expect(went).toEqual([HOME]);
  });

  it('says that the session has ended', async () => {
    open(WITH_DRINK);
    save();
    await answer({status: 'not-running', canOpen: true});
    fade();
    expect(went).toEqual([]);
    expect(recap()).toMatchObject({ended: {canOpen: true}, isLocked: false});
    expect(discardRecapDraft).not.toHaveBeenCalled();
    cross();
    expect(discardRecapDraft).toHaveBeenCalledTimes(1);
    fade();
    expect(went).toEqual([BACK]);
    expect(finishRecap).toHaveBeenCalledTimes(1);
  });

  it('opens the ended session over Home', async () => {
    const {rerender} = open(WITH_DRINK);
    save();
    mockStored = {[sessionId]: {...night, ongoing: false}};
    rerender(<MorningRecapScreen />);
    await answer({status: 'not-running', canOpen: true});
    act(() => recap().onOpenSession());
    fade();
    expect(went).toEqual([
      HOME,
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId),
    ]);
    expect(discardRecapDraft).toHaveBeenCalledTimes(1);
  });

  it.each(['full', 'no-units', 'unavailable'] as const)(
    'says that it was refused, and tries again: %s',
    async reason => {
      open(WITH_DRINK);
      save();
      await answer({status: 'refused', reason});
      expect(recap()).toMatchObject({isSaving: false, isLocked: false});
      act(() => recap().refusal?.onTryAgain());
      // Another try is a new one, and still a save.
      expect(recap()).toMatchObject({isSaving: true, isLocked: true});
      expect(recap().refusal).toBeUndefined();
      expect(finishRecap).toHaveBeenCalledTimes(2);
      expect(finishRecap).toHaveBeenLastCalledWith(WITH_DRINK, {
        shouldEnd: true,
        now,
      });
    },
  );

  it('takes a failed write as a refusal', async () => {
    open(WITH_DRINK);
    save();
    await fail();
    expect(recap().refusal).toBeDefined();
    expect(recap().isLocked).toBe(false);
  });

  it('forgets the refusal once the drinks change', async () => {
    open(WITH_DRINK);
    save();
    await answer({status: 'refused', reason: 'full'});
    act(() => recap().onTakeBack('new'));
    expect(recap().refusal).toBeUndefined();
    expect(takeBackRecapDrink).toHaveBeenCalledWith('new');
  });

  it('goes back from the refusal to where the user was', async () => {
    open(WITH_DRINK);
    save();
    await answer({status: 'refused', reason: 'full'});
    act(() => recap().refusal?.onDismiss());
    expect(recap().refusal).toBeUndefined();
    expect(finishRecap).toHaveBeenCalledTimes(1);
    fade();
    expect(went).toEqual([]);
  });
});

describe('a session that could not be checked', () => {
  const LATER = {shouldEnd: false, shouldKeepDraft: true, now};
  const saveUnconfirmed = async (draft?: RecapDraft) => {
    open(draft);
    save();
    await answer({status: 'refused', reason: 'unconfirmed'});
  };

  it('can be tried again', async () => {
    await saveUnconfirmed(WITH_DRINK);
    expect(recap()).toMatchObject({isSaving: false, isLocked: false});
    act(() => recap().refusal?.onTryAgain());
    expect(recap()).toMatchObject({isSaving: true, isLocked: true});
    expect(finishRecap).toHaveBeenLastCalledWith(WITH_DRINK, {
      shouldEnd: true,
      now,
    });
    await answer({status: 'ended', end: {ts: now.time, isAbout: true}});
    fade();
    expect(went).toEqual([HOME]);
  });

  it.each<[string, () => void]>([
    ['"Finish later"', () => act(() => recap().refusal?.onFinishLater?.())],
    ['the cross', cross],
    ['Escape', () => act(() => mockEscape.mock.lastCall?.[0]())],
  ])('is kept for later with %s', async (_name, press) => {
    await saveUnconfirmed(WITH_DRINK);
    press();
    expect(finishRecap).toHaveBeenCalledTimes(2);
    expect(finishRecap).toHaveBeenLastCalledWith(WITH_DRINK, LATER);
    // It stays as it is until it's gone, and takes nothing more.
    expect(recap()).toMatchObject({isLocked: true, isSaving: false});
    expect(recap().refusal).toBeDefined();
    await answer({status: 'left'});
    expect(recap().refusal).toBeDefined();
    fade();
    expect(went).toEqual([BACK]);
    expect(discardRecapDraft).not.toHaveBeenCalled();
  });

  it('is not over either when nothing was added', async () => {
    await saveUnconfirmed(EMPTY);
    cross();
    expect(finishRecap).toHaveBeenLastCalledWith(EMPTY, LATER);
    await answer({status: 'left'});
    fade();
    expect(went).toEqual([BACK]);
    expect(finishRecap).toHaveBeenCalledTimes(2);
  });

  it('says so when even that is refused, and tries the same again', async () => {
    await saveUnconfirmed(WITH_DRINK);
    act(() => recap().refusal?.onFinishLater?.());
    await answer({status: 'refused', reason: 'unavailable'});
    expect(recap().isLocked).toBe(false);
    expect(recap().refusal).toBeDefined();
    expect(recap().refusal?.onFinishLater).toBeUndefined();
    act(() => recap().refusal?.onTryAgain());
    expect(finishRecap).toHaveBeenLastCalledWith(WITH_DRINK, LATER);
  });

  it('offers it for nothing else', async () => {
    open(WITH_DRINK);
    save();
    await answer({status: 'refused', reason: 'full'});
    expect(recap().refusal?.onFinishLater).toBeUndefined();
  });

  it('that turns out to have ended keeps what got in', async () => {
    const {rerender} = open(WITH_DRINK);
    save();
    // The drink is in the live copy, and the server's answer isn't here yet.
    const [entry] = Object.values(night.entries ?? {});
    mockOnyx = {
      ...mockOnyx,
      [ONYXKEYS.ONGOING_SESSION_DATA]: {
        ...night,
        entries: {...night.entries, new: entry},
      },
    };
    mockStored = {[sessionId]: {...night, ongoing: false}};
    rerender(<MorningRecapScreen />);
    await answer({status: 'not-running', canOpen: true});
    expect(recap().ended).toEqual({canOpen: true, saved: 'all'});
  });
});

describe('the opening', () => {
  it('plays for a night that is new', () => {
    open();
    expect(mockShouldPlay).toBe(true);
  });

  it('leaves out one that was left halfway', () => {
    open(WITH_DRINK);
    expect(mockShouldPlay).toBe(false);
  });
});

describe('the cross', () => {
  it('leaves at once when nothing was added', () => {
    open();
    cross();
    expect(finishRecap).toHaveBeenCalledWith(EMPTY, {shouldEnd: false, now});
    fade();
    expect(went).toEqual([BACK]);
  });

  it('is the same with Escape, also before there is a draft', () => {
    render(<MorningRecapScreen />);
    act(() => mockEscape.mock.lastCall?.[0]());
    expect(finishRecap).toHaveBeenCalledWith(
      expect.objectContaining({sessionId, added: []}),
      {shouldEnd: false, now},
    );
    fade();
    expect(went).toEqual([BACK]);
  });

  it('waits until added drinks are in the session', async () => {
    open(WITH_DRINK);
    cross();
    fade();
    expect(went).toEqual([]);
    expect(recap()).toMatchObject({isLocked: true, isSaving: false});
    // A second press while it waits changes nothing.
    cross();
    expect(finishRecap).toHaveBeenCalledTimes(1);
    await answer({status: 'left'});
    fade();
    expect(went).toEqual([BACK]);
  });

  it.each([
    ['the cross', cross],
    ['a save', save],
  ])(
    'leaves at once after %s was refused, and keeps the draft',
    async (_, press) => {
      open(WITH_DRINK);
      press();
      await answer({status: 'refused', reason: 'full'});
      fade();
      expect(went).toEqual([]);
      expect(recap().refusal).toBeDefined();
      cross();
      fade();
      expect(went).toEqual([BACK]);
      expect(finishRecap).toHaveBeenCalledTimes(1);
      expect(discardRecapDraft).not.toHaveBeenCalled();
    },
  );

  it('tries again to leave, not to save, after it was refused', async () => {
    open(WITH_DRINK);
    cross();
    await answer({status: 'refused', reason: 'unavailable'});
    act(() => recap().refusal?.onTryAgain());
    expect(finishRecap).toHaveBeenLastCalledWith(WITH_DRINK, {
      shouldEnd: false,
      now,
    });
    await answer({status: 'left'});
    fade();
    expect(went).toEqual([BACK]);
  });

  it('says that the session has ended', async () => {
    open(WITH_DRINK);
    cross();
    await answer({status: 'not-running', canOpen: false});
    fade();
    expect(went).toEqual([]);
    expect(recap().ended).toEqual({canOpen: false});
  });
});

describe('leaving without the added drinks', () => {
  const refuse = async () => {
    open(WITH_DRINK);
    cross();
    await answer({status: 'refused', reason: 'full'});
    act(() => recap().refusal?.onLeaveEmpty());
  };

  it('takes them back, ends nothing and goes', async () => {
    await refuse();
    expect(takeBackRecapDrink).toHaveBeenCalledTimes(1);
    expect(takeBackRecapDrink).toHaveBeenCalledWith('new');
    // Asked once more, so that the recap counts as seen.
    const [draft, options] = jest.mocked(finishRecap).mock.lastCall ?? [];
    expect(draft).toMatchObject({sessionId, added: [], takenBack: ['new']});
    expect(options).toEqual({shouldEnd: false, now});
    fade();
    expect(went).toEqual([BACK]);
    await answer({status: 'left'});
    expect(discardRecapDraft).not.toHaveBeenCalled();
  });

  it('goes without waiting, and forgets the draft if even that is refused', async () => {
    await refuse();
    fade();
    expect(went).toEqual([BACK]);
    await answer({status: 'refused', reason: 'unavailable'});
    expect(discardRecapDraft).toHaveBeenCalledTimes(1);
  });

  it('forgets the draft when it fails', async () => {
    await refuse();
    await fail();
    fade();
    expect(discardRecapDraft).toHaveBeenCalledTimes(1);
    expect(went).toEqual([BACK]);
  });
});

describe('what happens elsewhere meanwhile', () => {
  it('says that the session was ended', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {[sessionId]: {...night, ongoing: false}};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true});
    // Still the night it was opened for.
    expect(recap().draft).toBe(WITH_DRINK);
  });

  it('says that it was shared, before more is added for nothing', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {[sessionId]: {...night, shared: true}};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true, isShared: true});
    cross();
    fade();
    expect(went).toEqual([BACK]);
    expect(finishRecap).not.toHaveBeenCalled();
  });

  const [firstEntry] = Object.values(night.entries ?? {});
  it.each<[string, Partial<DrinkingSession>]>([
    ['joined with others', {joined_id: 'joined'}],
    [
      'given a round by somebody',
      {
        entries: {
          ...night.entries,
          round: {...firstEntry, ts: firstEntry.ts + 1000, poured_by: 'kuba'},
        },
      },
    ],
  ])('says that it was %s, and that it goes on', (_name, change) => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {[sessionId]: {...night, ...change}};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true, isJoined: true});
    // The others' drinks don't get into the night behind the message.
    expect(recap().plan.drinkCount).toBe(5);

    act(() => recap().onOpenSession());
    expect(discardRecapDraft).toHaveBeenCalledTimes(1);
    fade();
    expect(went).toEqual([HOME, LIVE_SESSION]);
    expect(finishRecap).not.toHaveBeenCalled();
  });

  it('says so too when only the save finds it out', async () => {
    const {rerender} = open(WITH_DRINK);
    save();
    mockStored = {[sessionId]: {...night, joined_id: 'joined'}};
    rerender(<MorningRecapScreen />);
    // Still waiting for the answer.
    expect(recap().ended).toBeUndefined();
    await answer({status: 'not-running', canOpen: true});
    expect(recap().ended).toEqual({canOpen: true, isJoined: true});
  });

  it('goes on when the others were left again', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {[sessionId]: {...night, joined_id: 'joined'}};
    rerender(<MorningRecapScreen />);
    mockStored = sessions.stored;
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toBeUndefined();
    expect(recap().draft).toBe(WITH_DRINK);
  });

  it('says that a joined one was ended, once it is', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {
      [sessionId]: {...night, joined_id: 'joined', ongoing: false},
    };
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true});
  });

  it('says that it was deleted', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: false});
  });

  it('shows a drink that came in', () => {
    const {rerender} = open();
    const entry = Object.values(night.entries ?? {})[0];
    mockStored = {
      [sessionId]: {
        ...night,
        entries: {...night.entries, more: {...entry, ts: entry.ts + 1000}},
      },
    };
    rerender(<MorningRecapScreen />);
    expect(recap().plan.drinkCount).toBe(6);
  });

  it('says that no drink is left, and goes back from there', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {[sessionId]: {...night, entries: {}}};
    mockOnyx = {
      ...mockOnyx,
      [ONYXKEYS.ONGOING_SESSION_DATA]: {...night, entries: {}},
    };
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: false, isEmptied: true});
    // The night it was is still behind the message.
    expect(recap().plan.drinkCount).toBe(5);
    fade();
    expect(went).toEqual([]);
    cross();
    expect(discardRecapDraft).toHaveBeenCalledTimes(1);
    fade();
    expect(went).toEqual([BACK]);
  });

  it('goes on when the drinks are back', () => {
    const {rerender} = open(WITH_DRINK);
    mockStored = {[sessionId]: {...night, entries: {}}};
    mockOnyx = {
      ...mockOnyx,
      [ONYXKEYS.ONGOING_SESSION_DATA]: {...night, entries: {}},
    };
    rerender(<MorningRecapScreen />);
    mockStored = sessions.stored;
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toBeUndefined();
    expect(recap().draft).toBe(WITH_DRINK);
  });

  it('knows that another tab saved what was added', () => {
    const {rerender} = open(WITH_DRINK);
    const [entry] = Object.values(night.entries ?? {});
    const ended = {...night, ongoing: false};
    mockStored = {[sessionId]: ended};
    mockOnyx = {...mockOnyx, [ONYXKEYS.ONGOING_SESSION_DATA]: undefined};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true});
    mockStored = {
      [sessionId]: {...ended, entries: {...night.entries, new: entry}},
    };
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true, saved: 'all'});
    mockStored = {
      [sessionId]: {
        ...ended,
        entries: {...night.entries, new: {...entry, deleted: true}},
      },
    };
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true});
  });

  it('knows that another tab saved only some of what was added', () => {
    const {rerender} = open(
      withDrink(WITH_DRINK, {...WITH_DRINK.added[0], id: 'too-late'}),
    );
    const [entry] = Object.values(night.entries ?? {});
    mockStored = {
      [sessionId]: {
        ...night,
        ongoing: false,
        entries: {...night.entries, new: entry},
      },
    };
    mockOnyx = {...mockOnyx, [ONYXKEYS.ONGOING_SESSION_DATA]: undefined};
    rerender(<MorningRecapScreen />);
    expect(recap().ended).toEqual({canOpen: true, saved: 'some'});
  });

  describe('they went on drinking in the same session', () => {
    const [drink] = Object.values(night.entries ?? {});
    const tonight: DrinkingSession = {
      ...night,
      entries: {
        ...night.entries,
        tonight: {...drink, ts: Date.now() + 10 * 60 * 60 * 1000},
      },
    };

    it('gets out of the way and keeps what was added', async () => {
      const {rerender} = open(WITH_DRINK);
      mockStored = {[sessionId]: tonight};
      rerender(<MorningRecapScreen />);
      expect(finishRecap).toHaveBeenCalledTimes(1);
      expect(finishRecap).toHaveBeenCalledWith(WITH_DRINK, {
        shouldEnd: false,
        shouldKeepDraft: true,
        now: recap().now,
      });
      // As it was while it fades.
      expect(recap().plan.drinkCount).toBe(5);
      expect(recap().ended).toBeUndefined();
      await answer({status: 'left'});
      expect(recap().plan.drinkCount).toBe(5);
      expect(recap().isLocked).toBe(true);
      fade();
      expect(went).toEqual([BACK]);
      expect(finishRecap).toHaveBeenCalledTimes(1);
    });

    it('says so when what was added no longer fits', async () => {
      const {rerender} = open(WITH_DRINK);
      mockStored = {[sessionId]: tonight};
      rerender(<MorningRecapScreen />);
      await answer({status: 'refused', reason: 'full'});
      fade();
      expect(went).toEqual([]);
      // With tonight's drinks, or it couldn't say which don't fit.
      expect(recap().plan.drinkCount).toBe(6);
      expect(recap().refusal).toBeDefined();
      expect(recap().refusal?.onFinishLater).toBeUndefined();
      expect(finishRecap).toHaveBeenCalledTimes(1);

      // Without the drink the rest gets in, and then it goes.
      mockOnyx = {...mockOnyx, [ONYXKEYS.MORNING_RECAP_DRAFT]: EMPTY};
      act(() => recap().onTakeBack('new'));
      expect(finishRecap).toHaveBeenCalledTimes(2);
      await answer({status: 'left'});
      fade();
      expect(went).toEqual([BACK]);
    });

    it('goes when keeping it fails', async () => {
      const {rerender} = open(WITH_DRINK);
      mockStored = {[sessionId]: tonight};
      rerender(<MorningRecapScreen />);
      await fail();
      fade();
      expect(went).toEqual([BACK]);
    });

    it('during a save: closes with its answer', async () => {
      const {rerender} = open(WITH_DRINK);
      save();
      mockStored = {[sessionId]: tonight};
      rerender(<MorningRecapScreen />);
      expect(finishRecap).toHaveBeenCalledTimes(1);
      await answer({status: 'left'});
      fade();
      expect(went).toEqual([BACK]);
    });

    it('stays for a drink of last night that only comes in now', () => {
      const {rerender} = open(WITH_DRINK);
      mockStored = {
        [sessionId]: {
          ...night,
          entries: {...night.entries, late: {...drink, ts: drink.ts + 60000}},
        },
      };
      rerender(<MorningRecapScreen />);
      fade();
      expect(went).toEqual([]);
      expect(finishRecap).not.toHaveBeenCalled();
      expect(recap().plan.drinkCount).toBe(6);
    });
  });

  it('closes when it was left in another tab', () => {
    const {rerender} = open(WITH_DRINK);
    mockOnyx = {...mockOnyx, [ONYXKEYS.MORNING_RECAP_DRAFT]: undefined};
    rerender(<MorningRecapScreen />);
    // As it was while it fades.
    expect(recap().draft).toBe(WITH_DRINK);
    expect(recap().isLocked).toBe(true);
    fade();
    expect(went).toEqual([BACK]);
    expect(finishRecap).not.toHaveBeenCalled();
  });

  it('stays while its draft is only being started', () => {
    mockOnyx[ONYXKEYS.MORNING_RECAP_DRAFT] = undefined;
    const {rerender} = render(<MorningRecapScreen />);
    fade();
    mockOnyx = {...mockOnyx, [ONYXKEYS.MORNING_RECAP_DRAFT]: EMPTY};
    rerender(<MorningRecapScreen />);
    fade();
    expect(went).toEqual([]);
    expect(recap().draft).toBe(EMPTY);
  });
});
