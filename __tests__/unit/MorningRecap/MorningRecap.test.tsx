/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * The recap itself, the same for the real screen and the preview: what each
 * step says, what a tap asks for, and which buttons are there. The draft lives
 * in the test, as it does in the preview.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React, {useState} from 'react';
// eslint-disable-next-line no-restricted-imports -- what the app's own ScrollView draws
import {AccessibilityInfo, ScrollView} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import MorningRecap from '@components/MorningRecap';
import type {MorningRecapProps} from '@components/MorningRecap';
import {
  checkRecapDrink,
  createDraft,
  planRecap,
  withDrink,
  withoutDrink,
  withStep,
} from '@libs/MorningRecap';
import CONST from '@src/CONST';
import type {DrinkKey, DrinksToUnits, RecapDraft} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {
  buildNight,
  SAMPLE_NIGHTS,
  SATURDAY,
} from '../../utils/morningRecapNights';
import type {SampleNight} from '../../utils/morningRecapNights';

let mockIsReducedMotion = false;
let mockBackHandler: (() => boolean) | undefined;
let mockDayStartHour: DayStartHour;

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  __esModule: true,
  useReducedMotion: () => mockIsReducedMotion,
}));
jest.mock('@hooks/useAndroidBackButtonHandler', () => ({
  __esModule: true,
  default: (handler: () => boolean) => {
    mockBackHandler = handler;
  },
}));
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{
    default: (key: string) => string;
  }>('../../utils/translateEn');
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@hooks/useOwnDayStartHour', () => ({
  __esModule: true,
  default: () => mockDayStartHour,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@components/MorningRecap/EveningLine', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      accessibilityLabel,
      testID,
    }: {
      accessibilityLabel: string;
      testID: string;
    }) => <View accessibilityLabel={accessibilityLabel} testID={testID} />,
  };
});

const UNITS: DrinksToUnits = {
  small_beer: 0.5,
  beer: 1,
  wine: 1,
  weak_shot: 0.5,
  strong_shot: 1,
  cocktail: 1.5,
  other: 1,
};
const KEYS = Object.keys(UNITS) as DrinkKey[];
const SETTLE_MS = 600;
const HOUR_MS = 60 * 60 * 1000;

const onSave = jest.fn();
const onClose = jest.fn();
const onOpenSession = jest.fn();

type HostProps = {
  sample: SampleNight;
  initialDraft?: RecapDraft;
  units?: DrinksToUnits;
} & Partial<MorningRecapProps>;

/** Keeps the draft in state, as the preview does. */
function Host({sample, initialDraft, units = UNITS, ...rest}: HostProps) {
  const [draft, setDraft] = useState(
    initialDraft ?? createDraft(sample.sessionId),
  );
  const [count, setCount] = useState(0);
  const plan = planRecap(sample.night, draft);
  if (!plan) {
    return null;
  }
  return (
    <MorningRecap
      night={sample.night}
      plan={plan}
      draft={draft}
      now={sample.now}
      size={{width: 390, height: 763}}
      drinkKeys={KEYS}
      drinksToUnits={units}
      onAdd={(question, key) => {
        const answer = checkRecapDrink(sample.night, draft, key, units);
        if (answer === 'ok') {
          setCount(count + 1);
          setDraft(withDrink(draft, {id: `new-${count}`, key, question}));
        }
        return answer;
      }}
      onTakeBack={id => setDraft(current => withoutDrink(current, id))}
      onStepChange={step => setDraft(current => withStep(current, step))}
      onSave={onSave}
      onClose={onClose}
      onOpenSession={onOpenSession}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...rest}
    />
  );
}

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

/** Presses once the screen has been there long enough to take it. */
function press(testID: string) {
  wait(SETTLE_MS);
  fireEvent.press(screen.getByTestId(testID));
}

const lineOfText = () =>
  (
    screen.getByTestId('recap-line-of-text').props as {
      accessibilityLabel: string;
    }
  ).accessibilityLabel;
const has = (testID: string) => !!screen.queryByTestId(testID);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  // The replay has its own tests. Here every step comes at once.
  mockIsReducedMotion = true;
  mockDayStartHour = 0;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('a night with a gap', () => {
  const sample = SAMPLE_NIGHTS.fiveDrinks;

  it('opens on the first drink', () => {
    render(<Host sample={sample} />);
    expect(screen.getByText('Last night')).toBeOnTheScreen();
    expect(lineOfText()).toBe('Fri 25 Dec · from 19:35 · still running');
    expect(screen.getByText('Your first beer')).toBeOnTheScreen();
    expect(screen.getByText('5 drinks logged')).toBeOnTheScreen();
    expect(screen.getByText('Go through the night')).toBeOnTheScreen();
    expect(screen.getByText("Nothing's missing")).toBeOnTheScreen();
    expect(has('recap-back')).toBe(false);
  });

  it('goes through the questions to the save', () => {
    render(<Host sample={sample} />);
    press('recap-go-through');
    expect(
      screen.getByText('Anything between 21:00 and 22:55?'),
    ).toBeOnTheScreen();
    expect(has('recap-back')).toBe(true);
    // Not on the line yet, so the header doesn't say it either.
    expect(lineOfText()).toContain('still running');

    press('recap-chip-wine');
    expect(screen.getByTestId('recap-chip-count-wine')).toHaveTextContent('1');
    expect(screen.getByText('Next')).toBeOnTheScreen();

    press('recap-next');
    expect(screen.getByText('And after 23:50?')).toBeOnTheScreen();
    expect(lineOfText()).toBe('Fri 25 Dec · 19:35 to 23:50');
    press('recap-chip-beer');
    expect(lineOfText()).toBe('Fri 25 Dec · 19:35 to about 00:35');

    press('recap-next');
    expect(screen.getByTestId('recap-summary-total')).toHaveTextContent(
      '7 drinks · 7 units',
    );
    expect(screen.getByText('1 wine about 22:00')).toBeOnTheScreen();
    expect(screen.getByText('1 beer about 00:35')).toBeOnTheScreen();
    expect(
      screen.getByText('Saving ends the session about 00:35, not now.'),
    ).toBeOnTheScreen();

    press('recap-save');
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('adds one for each tap, and takes one back', () => {
    render(<Host sample={sample} initialDraft={getDraftAt(sample, 2)} />);
    press('recap-chip-beer');
    fireEvent.press(screen.getByTestId('recap-chip-beer'));
    fireEvent.press(screen.getByTestId('recap-chip-beer'));
    expect(screen.getByTestId('recap-chip-count-beer')).toHaveTextContent('3');
    expect(screen.getByTestId('recap-token-beer')).toHaveTextContent('3');

    fireEvent.press(screen.getByTestId('recap-token-beer'));
    expect(screen.getByTestId('recap-chip-count-beer')).toHaveTextContent('2');
    fireEvent.press(screen.getByTestId('recap-token-beer'));
    fireEvent.press(screen.getByTestId('recap-token-beer'));
    expect(has('recap-token-beer')).toBe(false);
    expect(screen.getByText('Nothing I remember')).toBeOnTheScreen();
    expect(lineOfText()).toContain('to 23:50');
  });

  it('lists drinks whose question is no longer asked under the last one', () => {
    // Two beers were added after 23:50. Then a drink at 00:40 was logged on
    // another device, so the last question starts there.
    const {sessionId, night, now} = sample;
    const added = {from: night.start_time + 4.25 * HOUR_MS};
    const draft = ['a', 'b'].reduce<RecapDraft>(
      (current, id) =>
        withDrink(current, {
          id,
          key: 'beer',
          question: {type: 'after', ...added},
        }),
      createDraft(sessionId),
    );
    const [last] = Object.values(night.entries ?? {}).slice(-1);
    const changed: SampleNight = {
      ...sample,
      now,
      night: {
        ...night,
        entries: {
          ...night.entries,
          elsewhere: {...last, ts: added.from + 50 * 60 * 1000},
        },
      },
    };
    render(<Host sample={changed} initialDraft={withStep(draft, 2)} />);
    expect(screen.getByText('And after 00:40?')).toBeOnTheScreen();
    expect(screen.getByTestId('recap-chip-count-beer')).toHaveTextContent('2');
    expect(screen.getByText('Next')).toBeOnTheScreen();
    press('recap-token-beer');
    press('recap-token-beer');
    expect(has('recap-token-beer')).toBe(false);
    press('recap-next');
    expect(screen.getByText('Nothing')).toBeOnTheScreen();
  });

  it('gives the focus to the heading of a step once it can be seen', () => {
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    render(<Host sample={sample} />);
    press('recap-go-through');
    focus.mockClear();
    wait(120);
    expect(focus).not.toHaveBeenCalled();
    wait(80);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    // A drink added isn't a new step.
    press('recap-chip-beer');
    wait(1000);
    expect(focus).toHaveBeenCalledTimes(1);
    focus.mockRestore();
  });

  it('does not save on a press meant for the screen before', () => {
    render(<Host sample={sample} initialDraft={getDraftAt(sample, 2)} />);
    press('recap-next');
    fireEvent.press(screen.getByTestId('recap-save'));
    expect(onSave).not.toHaveBeenCalled();
    press('recap-save');
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('jumps to the summary, and back from there to the first screen', () => {
    render(<Host sample={sample} />);
    press('recap-nothing-missing');
    expect(has('recap-summary')).toBe(true);
    expect(screen.getByText('Nothing')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('recap-back'));
    expect(screen.getByText('Your first beer')).toBeOnTheScreen();
  });

  it('goes on where it was left', () => {
    render(<Host sample={sample} initialDraft={getDraftAt(sample, 2)} />);
    expect(screen.getByText('And after 23:50?')).toBeOnTheScreen();
  });

  it('plays the night, and any tap ends that', () => {
    mockIsReducedMotion = false;
    render(<Host sample={sample} />);
    expect(has('recap-skip-replay')).toBe(false);
    press('recap-go-through');
    expect(has('recap-skip-replay')).toBe(true);
    wait(300);
    expect(screen.getByText('Drink 2 of 5 you logged.')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('recap-skip-replay'));
    expect(has('recap-skip-replay')).toBe(false);
    expect(
      screen.getByText('Anything between 21:00 and 22:55?'),
    ).toBeOnTheScreen();
  });

  it('shows the end it was saved with, not the one it had worked out', () => {
    const {rerender} = render(<Host sample={sample} />);
    press('recap-nothing-missing');
    expect(lineOfText()).toBe('Fri 25 Dec · 19:35 to 23:50');
    const savedEnd = {ts: sample.night.start_time + 5 * HOUR_MS, isAbout: true};
    rerender(<Host isLocked sample={sample} savedEnd={savedEnd} />);
    expect(lineOfText()).toBe('Fri 25 Dec · 19:35 to about 00:35');
    expect(screen.getByTestId('recap-summary-ends')).toHaveTextContent(
      /about 00:35/,
    );
  });

  it('says it is a test', () => {
    render(<Host isTest sample={sample} />);
    expect(
      screen.getByText('Last night (test, saves nothing)'),
    ).toBeOnTheScreen();
  });
});

describe('a night of one drink', () => {
  it('has one question, and says once when it starts and ends', () => {
    const sample = SAMPLE_NIGHTS.oneBeer;
    render(<Host sample={sample} />);
    expect(screen.getByText('One beer')).toBeOnTheScreen();
    press('recap-go-through');
    expect(screen.getByText('What came after 20:12?')).toBeOnTheScreen();
    expect(lineOfText()).toBe('Fri 25 Dec · starts and ends 20:12');
  });
});

it.each<[DayStartHour, string, string]>([
  [0, 'Friday night', 'Sat 26 Dec'],
  [4, 'Saturday morning', 'Sat 26 Dec'],
  [6, 'Friday night', 'Fri 25 Dec'],
])(
  "is on the day and under the name of an owner's day from %s",
  (dayStartHour, name, day) => {
    mockDayStartHour = dayStartHour;
    const sample = buildNight({
      drinks: ['05:30 beer'],
      now: `${SATURDAY} 13:00`,
    });
    render(<Host sample={sample} />);
    expect(screen.getByText(name)).toBeOnTheScreen();
    // The day can move, the clock doesn't.
    expect(lineOfText()).toBe(`${day} · from 05:30 · still running`);
  },
);

describe('what cannot be added', () => {
  const sample = SAMPLE_NIGHTS.fiveDrinks;

  it('says that the session is full, and adds nothing', () => {
    // Two beers are logged. A third would go over the limit, a wine would not.
    const units = {
      ...UNITS,
      beer: CONST.MAX_ALLOWED_UNITS / 3,
      wine: 0.01,
      strong_shot: 0.01,
    };
    render(
      <Host
        sample={sample}
        units={units}
        initialDraft={getDraftAt(sample, 2)}
      />,
    );
    press('recap-chip-beer');
    expect(has('recap-token-beer')).toBe(false);
    expect(screen.getByTestId('recap-question-hint')).toHaveTextContent(
      /full|limit|units/i,
    );
    expect(screen.getByTestId('recap-chip-beer')).toBeDisabled();
    press('recap-chip-wine');
    expect(has('recap-token-wine')).toBe(true);
  });

  it('says so when there is no session to add to, until something works', () => {
    const onAdd = jest.fn(() => 'unavailable' as const);
    render(
      <Host
        sample={sample}
        initialDraft={getDraftAt(sample, 2)}
        onAdd={onAdd}
      />,
    );
    const hint = () => screen.getByTestId('recap-question-hint');
    expect(hint()).toHaveTextContent('Tap what you had. Each tap adds one.');
    press('recap-chip-beer');
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(hint()).not.toHaveTextContent(
      'Tap what you had. Each tap adds one.',
    );
    expect(has('recap-token-beer')).toBe(false);
  });

  it('waits for the draft before the first question', () => {
    render(<Host sample={sample} draft={undefined} />);
    press('recap-go-through');
    expect(screen.getByText('Your first beer')).toBeOnTheScreen();
  });
});

describe('the way out', () => {
  const sample = SAMPLE_NIGHTS.fiveDrinks;

  it('goes a step back with Android’s button, and closes from the first', () => {
    render(<Host sample={sample} initialDraft={getDraftAt(sample, 1)} />);
    act(() => {
      expect(mockBackHandler?.()).toBe(true);
    });
    expect(screen.getByText('Your first beer')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      expect(mockBackHandler?.()).toBe(true);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('takes nothing while it is locked', () => {
    const at = getDraftAt(sample, 2);
    const {rerender} = render(
      <Host isLocked sample={sample} initialDraft={at} />,
    );
    press('recap-chip-beer');
    expect(has('recap-token-beer')).toBe(false);
    act(() => {
      expect(mockBackHandler?.()).toBe(true);
    });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('recap-back'));
    expect(screen.getByText('And after 23:50?')).toBeOnTheScreen();

    press('recap-next');
    expect(screen.getByText('And after 23:50?')).toBeOnTheScreen();

    rerender(<Host sample={sample} initialDraft={at} />);
    press('recap-next');
    rerender(<Host isLocked isSaving sample={sample} initialDraft={at} />);
    press('recap-save');
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('a refused save', () => {
  const sample = SAMPLE_NIGHTS.fiveDrinks;
  const plan = planRecap(sample.night, undefined);
  const [question] = plan?.questions ?? [];
  const refusal = {
    onTryAgain: jest.fn(),
    onLeaveEmpty: jest.fn(),
    onDismiss: jest.fn(),
  };
  const getDraft = (keys: DrinkKey[]) =>
    keys.reduce<RecapDraft>(
      (draft, key, index) =>
        withDrink(draft, {id: `new-${index}`, key, question}),
      createDraft(sample.sessionId),
    );
  const NO_WINE = {...UNITS, wine: 0};
  // Two of the five drinks are beers: 99 units with the other three.
  const FULL_NIGHT = {...UNITS, beer: 48};

  it("names the drinks that don't fit, and takes back only those", () => {
    const {rerender} = render(
      <Host
        sample={sample}
        initialDraft={getDraft(['cocktail', 'wine', 'wine'])}
        units={NO_WINE}
        refusal={refusal}
      />,
    );
    expect(screen.getByText("Can't add 2 wines")).toBeOnTheScreen();
    expect(
      screen.getByText(
        "A drink that counts as 0 units in your settings can't be added.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Take them back')).toBeOnTheScreen();
    press('recap-refused-fix');
    expect(refusal.onTryAgain).not.toHaveBeenCalled();

    rerender(<Host sample={sample} units={NO_WINE} />);
    press('recap-nothing-missing');
    expect(screen.getByTestId('recap-summary-added')).toHaveTextContent(
      /1 cocktail/,
    );
    expect(screen.getByTestId('recap-summary-added')).not.toHaveTextContent(
      /wine/,
    );
  });

  it('says that the session is full', () => {
    render(
      <Host
        sample={sample}
        initialDraft={getDraft(['strong_shot'])}
        units={FULL_NIGHT}
        refusal={refusal}
      />,
    );
    expect(screen.getByText("Can't add a strong shot")).toBeOnTheScreen();
    expect(
      screen.getByText('A session can hold up to 99 units.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Take it back')).toBeOnTheScreen();
  });

  it('offers another try when no drink is in the way', () => {
    render(
      <Host
        sample={sample}
        initialDraft={getDraft(['beer'])}
        refusal={refusal}
      />,
    );
    expect(screen.getByText("Couldn't save it right now")).toBeOnTheScreen();
    press('recap-refused-fix');
    expect(refusal.onTryAgain).toHaveBeenCalledTimes(1);
  });

  describe('because the session could not be checked', () => {
    const onFinishLater = jest.fn();
    const unconfirmed = {...refusal, onFinishLater};

    it('says that what was added is kept, and offers both ways on', () => {
      render(
        <Host
          sample={sample}
          initialDraft={getDraft(['beer'])}
          refusal={unconfirmed}
        />,
      );
      expect(screen.getByText("Couldn't check the session")).toBeOnTheScreen();
      expect(
        screen.getByText(
          'It may have ended on another device. What you added is kept.',
        ),
      ).toBeOnTheScreen();
      expect(has('recap-refused-leave')).toBe(false);
      // Where "Save" was a moment ago.
      fireEvent.press(screen.getByTestId('recap-finish-later'));
      expect(onFinishLater).not.toHaveBeenCalled();
      press('recap-finish-later');
      expect(onFinishLater).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Try again')).toBeOnTheScreen();
      press('recap-refused-fix');
      expect(refusal.onTryAgain).toHaveBeenCalledTimes(1);
      expect(refusal.onLeaveEmpty).not.toHaveBeenCalled();
    });

    it('says nothing about added drinks when there are none', () => {
      render(<Host sample={sample} refusal={unconfirmed} />);
      expect(
        screen.getByText('It may have ended on another device.'),
      ).toBeOnTheScreen();
      expect(screen.getByText('Finish later')).toBeOnTheScreen();
    });

    it('takes nothing while it leaves', () => {
      render(<Host isLocked sample={sample} refusal={unconfirmed} />);
      press('recap-finish-later');
      press('recap-refused-fix');
      expect(onFinishLater).not.toHaveBeenCalled();
      expect(refusal.onTryAgain).not.toHaveBeenCalled();
    });

    it("comes after drinks that don't fit", () => {
      render(
        <Host
          sample={sample}
          initialDraft={getDraft(['wine'])}
          units={NO_WINE}
          refusal={unconfirmed}
        />,
      );
      expect(screen.getByText("Can't add a wine")).toBeOnTheScreen();
      expect(has('recap-finish-later')).toBe(false);
      expect(has('recap-refused-leave')).toBe(true);
    });
  });

  it('can always be left, with nothing added', () => {
    render(
      <Host
        sample={sample}
        initialDraft={getDraft(['wine'])}
        units={NO_WINE}
        refusal={refusal}
      />,
    );
    // Where "Save" was a moment ago: a second tap on that isn't meant for it.
    fireEvent.press(screen.getByTestId('recap-refused-leave'));
    expect(refusal.onLeaveEmpty).not.toHaveBeenCalled();
    press('recap-refused-leave');
    expect(refusal.onLeaveEmpty).toHaveBeenCalledTimes(1);
  });

  it('goes back to the night with the arrow and with the back button', () => {
    render(
      <Host
        sample={sample}
        initialDraft={getDraft(['wine'])}
        units={NO_WINE}
        refusal={refusal}
      />,
    );
    fireEvent.press(screen.getByTestId('recap-back'));
    act(() => {
      expect(mockBackHandler?.()).toBe(true);
    });
    expect(refusal.onDismiss).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is said over a replay, with its buttons in sight', () => {
    mockIsReducedMotion = false;
    const {rerender} = render(<Host sample={sample} />);
    press('recap-go-through');
    expect(has('recap-skip-replay')).toBe(true);
    rerender(<Host sample={sample} refusal={refusal} />);
    expect(has('recap-refused')).toBe(true);
    expect(has('recap-skip-replay')).toBe(false);
    press('recap-refused-leave');
    expect(refusal.onLeaveEmpty).toHaveBeenCalledTimes(1);
  });
});

it('shows the time a drink got in the session, once it is there', () => {
  // "Finish later" put it there at 00:35. With a second one tapped since, the
  // rough times are others, but the session ends by the entries.
  const sample = SAMPLE_NIGHTS.fiveDrinks;
  const last = planRecap(sample.night, undefined)?.questions.at(-1);
  if (!last) {
    throw new Error('The night has no question');
  }
  const draft = withStep(
    withDrink(createDraft(sample.sessionId), {
      id: 'new',
      key: 'wine',
      question: last,
    }),
    3,
  );
  const [entry] = Object.values(sample.night.entries ?? {});
  const ts = last.from + 20 * 60 * 1000;
  const night = {
    ...sample.night,
    entries: {
      ...sample.night.entries,
      new: {...entry, key: 'wine' as const, ts},
    },
  };
  render(<Host sample={{...sample, night}} initialDraft={draft} />);
  expect(screen.getByTestId('recap-summary-added')).toHaveTextContent(/00:10/);
  expect(screen.getByTestId('recap-summary-added')).not.toHaveTextContent(
    /00:35/,
  );
});

it('starts the replay and each step at the top of a low window', () => {
  mockIsReducedMotion = false;
  render(<Host sample={SAMPLE_NIGHTS.fiveDrinks} />);
  const [room] = screen.UNSAFE_getAllByType(ScrollView);
  const {scrollTo} = room.instance as {scrollTo: jest.Mock};
  scrollTo.mockClear();
  press('recap-go-through');
  expect(has('recap-skip-replay')).toBe(true);
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith({y: 0, animated: false});
  wait(300);
  fireEvent.press(screen.getByTestId('recap-skip-replay'));
  expect(has('recap-question')).toBe(true);
  expect(scrollTo).toHaveBeenCalledTimes(2);
  press('recap-chip-beer');
  expect(scrollTo).toHaveBeenCalledTimes(2);
});

describe('a session that has ended elsewhere', () => {
  const sample = SAMPLE_NIGHTS.fiveDrinks;

  it('offers to open it', () => {
    render(<Host sample={sample} ended={{canOpen: true}} />);
    expect(has('recap-ended')).toBe(true);
    expect(has('recap-back')).toBe(false);
    expect(lineOfText()).toBe('Fri 25 Dec');
    fireEvent.press(screen.getByTestId('recap-open-session'));
    expect(onOpenSession).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('recap-ended-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('says that what was added is lost, unless another tab saved it', () => {
    const notSaved = /Nothing you added here was saved/;
    const draft = withDrink(createDraft(sample.sessionId), {
      id: 'a',
      key: 'beer',
      question: {type: 'after', from: sample.night.start_time},
    });
    const {rerender} = render(
      <Host sample={sample} draft={draft} ended={{canOpen: true}} />,
    );
    expect(screen.getByText(notSaved)).toBeOnTheScreen();
    rerender(
      <Host
        sample={sample}
        draft={draft}
        ended={{canOpen: true, saved: 'some'}}
      />,
    );
    expect(screen.queryByText(notSaved)).not.toBeOnTheScreen();
    expect(
      screen.getByText(/Some drinks you added here weren't saved/),
    ).toBeOnTheScreen();
    rerender(
      <Host
        sample={sample}
        draft={draft}
        ended={{canOpen: true, saved: 'all'}}
      />,
    );
    expect(screen.queryByText(/saved/)).not.toBeOnTheScreen();
    rerender(
      <Host
        sample={sample}
        draft={draft}
        ended={{canOpen: false, isEmptied: true}}
      />,
    );
    expect(
      screen.getByText('This session has no drinks now'),
    ).toBeOnTheScreen();
    expect(screen.getByText(notSaved)).toBeOnTheScreen();
    expect(has('recap-open-session')).toBe(false);
  });

  it('says that a joined one goes on', () => {
    render(<Host sample={sample} ended={{canOpen: true, isJoined: true}} />);
    expect(
      screen.getByText('Others can add drinks to this session now'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'The session is still running. You can add drinks and end it there.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/already ended/)).not.toBeOnTheScreen();
    expect(has('recap-open-session')).toBe(true);
  });

  it('only closes when it was deleted', () => {
    render(<Host sample={sample} ended={{canOpen: false}} />);
    expect(has('recap-open-session')).toBe(false);
    expect(has('recap-ended-close')).toBe(true);
    act(() => {
      expect(mockBackHandler?.()).toBe(true);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

function getDraftAt({sessionId}: SampleNight, step: number): RecapDraft {
  return withStep(createDraft(sessionId), step);
}
