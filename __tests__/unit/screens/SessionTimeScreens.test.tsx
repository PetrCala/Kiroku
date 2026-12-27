/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The screens that change a session's times and its day, down to what they
 * hand to the actions. Which day a typed time lands on is in
 * `TimeOfDayUtils.test`.
 */
import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import showAlert from '@components/Alert';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type * as DSUtilsModule from '@libs/DrinkingSessionUtils';
import SessionDateScreen from '@screens/DrinkingSession/SessionDateScreen';
import SessionTimesScreen from '@screens/DrinkingSession/SessionTimesScreen';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@libs/DrinkingSessionUtils', () => ({
  ...jest.requireActual<typeof DSUtilsModule>('@libs/DrinkingSessionUtils'),
  getDrinkingSessionData: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  setSessionTimes: jest.fn(),
  updateSessionDate: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), dismissModal: jest.fn()},
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
  useOnyx: () => [undefined],
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string) =>
      key === 'sessionTimesScreen.dayFormat' ? 'EEE, MMM d' : key,
    preferredLocale: 'en',
  }),
}));
let mockDayStartHour = 0;
jest.mock('@hooks/useOwnDayStartHour', () => ({
  __esModule: true,
  default: () => mockDayStartHour,
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FormHelpMessage', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children: string}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({message}: {message: string}) => <Text>{message}</Text>,
  };
});
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});
jest.mock('@components/TextInput', () => {
  const {TextInput} = jest.requireActual<{TextInput: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: TextInput};
});
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      onPress,
      isDisabled,
    }: {
      onPress: () => void;
      isDisabled?: boolean;
    }) => (
      <Text testID="save" onPress={isDisabled ? undefined : onPress}>
        Save
      </Text>
    ),
  };
});
type CalendarProps = {
  initialDate: Date;
  maxDate: Date;
  onChangeSingle: (date: Date) => void;
};
const mockCalendar = jest.fn<null, [CalendarProps]>(() => null);
jest.mock('@components/DateSelectorModal/Calendar', () => ({
  __esModule: true,
  default: (props: CalendarProps) => mockCalendar(props),
}));

const at = (local: string) => Date.parse(`${local.replace(' ', 'T')}:00+01:00`);

function show(
  Screen: typeof SessionTimesScreen | typeof SessionDateScreen,
  session: Partial<DrinkingSession>,
) {
  jest.mocked(DSUtils.getDrinkingSessionData).mockReturnValue({
    id: 's1',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ...session,
  } as DrinkingSession);
  const AnyScreen = Screen as React.ComponentType<{route: unknown}>;
  render(<AnyScreen route={{params: {sessionId: 's1'}}} />);
}

const field = (name: string) => screen.getByTestId(`session-${name}`);
const type = (name: string, ...texts: string[]) =>
  texts.forEach(text => fireEvent.changeText(field(name), text));
const save = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId('save'));
    await Promise.resolve();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDayStartHour = 0;
  jest.useFakeTimers({now: at('2026-12-15 12:00')});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('SessionTimesScreen', () => {
  it('takes a start back over midnight, key by key', async () => {
    show(SessionTimesScreen, {
      start_time: at('2026-12-13 00:10'),
      end_time: at('2026-12-13 03:00'),
    });
    type('start-time-hours', '2', '23');
    expect(field('start-time-hours').props.value).toBe('23');
    expect(
      screen.getByText('sessionTimesScreen.start · Sat, Dec 12'),
    ).toBeTruthy();
    // The day of the end is no longer the start's.
    expect(
      screen.getByText('sessionTimesScreen.end · Sun, Dec 13'),
    ).toBeTruthy();
    await save();
    expect(DS.setSessionTimes).toHaveBeenCalledWith(
      's1',
      at('2026-12-12 23:10'),
      at('2026-12-13 03:00'),
    );
  });

  it('leaves room for the second digit, and pads the time once left', () => {
    show(SessionTimesScreen, {
      start_time: at('2026-12-13 20:00'),
      end_time: at('2026-12-13 23:00'),
    });
    type('start-time-hours', '9');
    expect(field('start-time-hours').props.value).toBe('9');
    fireEvent(field('start-time-hours'), 'blur');
    expect(field('start-time-hours').props.value).toBe('09');
    type('start-time-minutes', '75');
    expect(field('start-time-minutes').props.value).toBe('59');
  });

  it('takes the end of a day entry along until it gets its own', async () => {
    show(SessionTimesScreen, {
      type: CONST.SESSION.TYPES.EDIT,
      start_time: at('2026-12-13 00:00'),
      end_time: at('2026-12-13 00:00'),
    });
    type('start-time-hours', '2', '20');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-13 20:00'),
      at('2026-12-13 20:00'),
    );
    type('end-time-hours', '0', '02');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-13 20:00'),
      at('2026-12-14 02:00'),
    );
  });

  it('keeps the end of a session entered with hours, key by key', async () => {
    show(SessionTimesScreen, {
      type: CONST.SESSION.TYPES.EDIT,
      start_time: at('2026-12-10 15:00'),
      end_time: at('2026-12-10 20:00'),
    });
    // 20:00 on the way to 20:30: for one key the start is where the end is.
    type('start-time-hours', '2', '20');
    type('start-time-minutes', '3', '30');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-10 20:30'),
      at('2026-12-11 20:00'),
    );
    type('start-time-hours', '1', '14');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-10 14:30'),
      at('2026-12-10 20:00'),
    );
  });

  it('keeps the end typed for a day entry, also where it meets the start', async () => {
    show(SessionTimesScreen, {
      type: CONST.SESSION.TYPES.EDIT,
      start_time: at('2026-12-13 00:00'),
      end_time: at('2026-12-13 00:00'),
    });
    type('end-time-hours', '2', '20');
    type('start-time-hours', '2', '20', '1', '18');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-13 18:00'),
      at('2026-12-13 20:00'),
    );
  });

  it.each([
    ['at once', ['']],
    ['after a key', ['3', '']],
  ])("doesn't take an end field emptied %s for an end", async (_name, keys) => {
    show(SessionTimesScreen, {
      type: CONST.SESSION.TYPES.EDIT,
      start_time: at('2026-12-13 00:00'),
      end_time: at('2026-12-13 00:00'),
    });
    type('end-time-hours', ...keys);
    fireEvent(field('end-time-hours'), 'blur');
    type('start-time-hours', '2', '20');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-13 20:00'),
      at('2026-12-13 20:00'),
    );
  });

  it('takes an emptied field for no answer, not for midnight', async () => {
    show(SessionTimesScreen, {
      start_time: at('2026-12-13 20:15'),
      end_time: at('2026-12-13 23:00'),
    });
    type('start-time-hours', '');
    expect(field('start-time-hours').props.value).toBe('');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-13 20:15'),
      at('2026-12-13 23:00'),
    );
    fireEvent(field('start-time-hours'), 'blur');
    expect(field('start-time-hours').props.value).toBe('20');
  });

  it('takes the typing back when the field is emptied key by key', async () => {
    show(SessionTimesScreen, {
      start_time: at('2026-12-13 23:00'),
      end_time: at('2026-12-14 03:00'),
    });
    // 02 is nearer on the next day, which is only a stop on the way.
    type('start-time-hours', '2', '');
    fireEvent(field('start-time-hours'), 'blur');
    expect(field('start-time-hours').props.value).toBe('23');
    await save();
    expect(DS.setSessionTimes).toHaveBeenLastCalledWith(
      's1',
      at('2026-12-13 23:00'),
      at('2026-12-14 03:00'),
    );
  });

  it('refuses an end that could only be in the future', async () => {
    show(SessionTimesScreen, {
      start_time: at('2026-12-15 10:00'),
      end_time: at('2026-12-15 11:00'),
    });
    type('end-time-hours', '9');
    expect(
      screen.getByText('sessionTimesScreen.error.endBeforeStart'),
    ).toBeTruthy();
    await save();
    expect(DS.setSessionTimes).not.toHaveBeenCalled();
  });

  it('has no end for a running session, and sends none', async () => {
    const start = at('2026-12-15 10:00');
    show(SessionTimesScreen, {
      start_time: start,
      end_time: start,
      ongoing: true,
    });
    expect(screen.queryByTestId('session-end-time-hours')).toBeNull();
    type('start-time-hours', '11');
    await save();
    expect(DS.setSessionTimes).toHaveBeenCalledWith(
      's1',
      at('2026-12-15 11:00'),
      undefined,
    );
  });
});

describe('SessionDateScreen', () => {
  const calendar = () => {
    const [props] = mockCalendar.mock.lastCall ?? [];
    if (!props) {
      throw new Error('The calendar was never drawn');
    }
    return props;
  };
  const localDay = (date: Date) => [date.getMonth() + 1, date.getDate()];

  it("shows the session's day in its own timezone, and hands over a day", async () => {
    show(SessionDateScreen, {
      // 00:30 on the 14th in Tokyo
      start_time: Date.UTC(2026, 11, 13, 15, 30),
      timezone: 'Asia/Tokyo',
    });
    expect(localDay(calendar().initialDate)).toEqual([12, 14]);
    // 12:00 in Prague is 20:00 on the same day in Tokyo.
    expect(localDay(calendar().maxDate)).toEqual([12, 15]);

    act(() => calendar().onChangeSingle(new Date(2026, 11, 10)));
    await save();
    expect(DS.updateSessionDate).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({timezone: 'Asia/Tokyo'}),
      '2026-12-10',
    );
  });

  it('reaches to today in the timezone of the session', () => {
    show(SessionDateScreen, {
      start_time: Date.UTC(2026, 11, 13, 15, 30),
      timezone: 'Pacific/Kiritimati',
    });
    expect(localDay(calendar().maxDate)).toEqual([12, 16]);
  });

  it('opens on today for half a session, with no start yet, and moves nothing', async () => {
    show(SessionDateScreen, {start_time: undefined});
    expect(localDay(calendar().initialDate)).toEqual([12, 15]);
    expect(localDay(calendar().maxDate)).toEqual([12, 15]);
    await save();
    expect(DS.updateSessionDate).not.toHaveBeenCalled();
    expect(showAlert).toHaveBeenCalledWith('sessionDateScreen.error.load');
  });

  describe('for a session from 01:30, with a day that starts at 6', () => {
    const openAt = (now: string, hour: number, start = '2026-12-12 01:30') => {
      jest.setSystemTime(at(now));
      mockDayStartHour = hour;
      show(SessionDateScreen, {start_time: at(start)});
      return localDay(calendar().maxDate);
    };

    it("doesn't offer today, where it would start tomorrow", () => {
      expect(openAt('2026-12-19 10:00', 6)).toEqual([12, 18]);
      expect(localDay(calendar().initialDate)).toEqual([12, 11]);
    });

    it('offers a today that began yesterday, once 01:30 has passed', () => {
      // At 02:00 on Saturday it's still Friday.
      expect(openAt('2026-12-19 02:00', 6)).toEqual([12, 18]);
      cleanup();
      expect(openAt('2026-12-19 01:00', 6)).toEqual([12, 17]);
    });

    it('keeps its own day, today included', () => {
      // Both from the night it is, Friday's
      expect(openAt('2026-12-19 02:00', 6, '2026-12-19 01:30')).toEqual([
        12, 18,
      ]);
      cleanup();
      // Its clock can be ahead of the phone's.
      expect(openAt('2026-12-19 01:00', 6, '2026-12-19 01:30')).toEqual([
        12, 18,
      ]);
    });

    it('offers today for one from the evening, and to everybody on midnight', () => {
      expect(openAt('2026-12-19 10:00', 6, '2026-12-11 23:00')).toEqual([
        12, 19,
      ]);
      cleanup();
      expect(openAt('2026-12-19 10:00', 0)).toEqual([12, 19]);
      cleanup();
      expect(openAt('2026-12-19 01:00', 0)).toEqual([12, 19]);
    });
  });

  it("reaches to the session's own day when that's later", () => {
    show(SessionDateScreen, {
      start_time: Date.UTC(2026, 11, 16, 12, 0),
      timezone: 'Europe/Prague',
    });
    expect(localDay(calendar().maxDate)).toEqual([12, 16]);
  });
});
