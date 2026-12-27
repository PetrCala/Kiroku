/* eslint-disable @typescript-eslint/naming-convention -- jest mock keys */
import {act, cleanup, render} from '@testing-library/react-native';
import {endOfDay, format} from 'date-fns';
import React from 'react';
import StatsContextProvider from '@components/StatsContextProvider';
import useStatsContext from '@hooks/useStatsContext';
import type {StatsContextValue} from '@components/StatsContextProvider';

let mockOnyxValue: unknown;
let mockSessions: unknown;
let mockUserData: unknown;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    merge: jest.fn(() => Promise.resolve()),
    connect: jest.fn(() => 0),
    connectWithoutView: jest.fn(() => 0),
    disconnect: jest.fn(),
    set: jest.fn(() => Promise.resolve()),
    init: jest.fn(),
  },
  useOnyx: () => [mockOnyxValue, {status: 'loaded'}],
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires, @typescript-eslint/no-unsafe-member-access, rulesdir/prefer-actions-set-data
const merge = require('react-native-onyx').default.merge as jest.Mock;

jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@hooks/useCachedDrinkingSessions', () => ({
  __esModule: true,
  default: () => [mockSessions, {status: 'loaded'}],
}));

/** Called when the app comes to the front or leaves it. */
const mockOnVisibilityChange = new Set<() => void>();
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    onVisibilityChange: (callback: () => void) => {
      mockOnVisibilityChange.add(callback);
      return () => mockOnVisibilityChange.delete(callback);
    },
  },
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'u1'}}}),
}));

// The provider fills the user's own older sessions through this hook. Its
// behaviour is covered in `selfSessionWindow.test.tsx`.
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const NOW = new Date(2026, 4, 15, 12);

const capturedRef: {current: StatsContextValue | null} = {current: null};

function Probe() {
  const ctxValue = useStatsContext();
  // eslint-disable-next-line react-compiler/react-compiler, react-hooks/immutability
  capturedRef.current = ctxValue;
  return null;
}

function renderProvider() {
  render(
    <StatsContextProvider now={NOW}>
      <Probe />
    </StatsContextProvider>,
  );
}

function getCtx(): StatsContextValue {
  if (!capturedRef.current) {
    throw new Error('Probe never reported a context value');
  }
  return capturedRef.current;
}

beforeEach(() => {
  merge.mockClear();
  mockOnyxValue = undefined;
  mockSessions = undefined;
  mockUserData = {userID: 'u1', earliest_session_at: 1_700_000_000_000};
  capturedRef.current = null;
});

describe('StatsContextProvider', () => {
  it('uses the documented defaults on first mount', () => {
    renderProvider();

    expect(getCtx().range.preset).toBe('M');
    expect(getCtx().comparison).toBe('none');
    expect(getCtx().drinkTypeFilter.size).toBe(0);
    expect(getCtx().userIds).toEqual(['u1']);
  });

  it('setRange("W") recomputes start/end via derivePresetRange', () => {
    renderProvider();
    const startBefore = getCtx().range.start;

    act(() => {
      getCtx().setRange({preset: 'W'});
    });

    expect(getCtx().range.preset).toBe('W');
    expect(getCtx().range.start.getTime()).not.toBe(startBefore.getTime());
    expect(merge).toHaveBeenCalledWith('statisticsFilters', {
      preset: 'W',
      customStart: undefined,
      customEnd: undefined,
    });
  });

  it('setRange Custom stores both dates and persists them as ISO strings', () => {
    renderProvider();
    const start = new Date(2026, 0, 10);
    const end = new Date(2026, 1, 20, 23, 59, 59, 999);

    act(() => {
      getCtx().setRange({preset: 'Custom', start, end});
    });

    expect(getCtx().range.preset).toBe('Custom');
    expect(getCtx().range.start).toEqual(start);
    expect(getCtx().range.end).toEqual(end);
    expect(merge).toHaveBeenCalledWith(
      'statisticsFilters',
      expect.objectContaining({
        preset: 'Custom',
        customStart: '2026-01-10',
        customEnd: '2026-02-20',
      }),
    );
  });

  it('setDrinkTypeFilter persists as an array and updates the Set', () => {
    renderProvider();

    act(() => {
      getCtx().setDrinkTypeFilter(new Set(['beer']));
    });

    expect(getCtx().drinkTypeFilter.has('beer')).toBe(true);
    expect(merge).toHaveBeenCalledWith('statisticsFilters', {
      drinkTypeFilter: ['beer'],
    });
  });

  it('rehydrates preset and drinkTypeFilter from Onyx; comparison still resets to none', () => {
    mockOnyxValue = {
      preset: 'Custom',
      customStart: '2026-01-10',
      customEnd: '2026-02-20',
      drinkTypeFilter: ['wine', 'cocktail'],
    };

    renderProvider();

    expect(getCtx().range.preset).toBe('Custom');
    expect(getCtx().range.start.getFullYear()).toBe(2026);
    expect(getCtx().range.start.getMonth()).toBe(0);
    expect(getCtx().range.end.getMonth()).toBe(1);
    expect(Array.from(getCtx().drinkTypeFilter).sort()).toEqual([
      'cocktail',
      'wine',
    ]);
    expect(getCtx().comparison).toBe('none');
  });

  it('switching from Custom back to a preset lands on the period holding the custom range start', () => {
    renderProvider();
    const customStart = new Date(2026, 0, 10);
    const customEnd = new Date(2026, 0, 20, 23, 59, 59, 999);

    act(() => {
      getCtx().setRange({preset: 'Custom', start: customStart, end: customEnd});
    });
    act(() => {
      getCtx().setRange({preset: 'M'});
    });

    // now = 2026-05-15, custom start = January → the January window, not "this
    // month".
    expect(getCtx().range.preset).toBe('M');
    expect(getCtx().range.isLatest).toBe(false);
    expect(getCtx().range.start.getFullYear()).toBe(2026);
    expect(getCtx().range.start.getMonth()).toBe(0);
    expect(getCtx().range.end.getMonth()).toBe(0);
  });

  it('entering Custom remembers the previous preset, and revertFromCustom returns to it at the custom start', () => {
    renderProvider();
    act(() => {
      getCtx().setRange({preset: 'W'});
    });

    merge.mockClear();
    const customStart = new Date(2025, 11, 10);
    const customEnd = new Date(2025, 11, 20, 23, 59, 59, 999);
    act(() => {
      getCtx().setRange({preset: 'Custom', start: customStart, end: customEnd});
    });

    expect(merge).toHaveBeenCalledWith(
      'statisticsFilters',
      expect.objectContaining({preset: 'Custom', presetBeforeCustom: 'W'}),
    );

    act(() => {
      getCtx().revertFromCustom();
    });

    const {range} = getCtx();
    expect(range.preset).toBe('W');
    expect(range.isLatest).toBe(false);
    // The landing window contains the custom range's start (week-alignment
    // agnostic).
    expect(range.start.getTime()).toBeLessThanOrEqual(customStart.getTime());
    expect(range.end.getTime()).toBeGreaterThanOrEqual(customStart.getTime());
    expect(merge).toHaveBeenCalledWith(
      'statisticsFilters',
      expect.objectContaining({
        preset: 'W',
        customStart: undefined,
        customEnd: undefined,
        presetBeforeCustom: undefined,
      }),
    );
  });

  it('revertFromCustom uses the persisted presetBeforeCustom after a restart', () => {
    mockOnyxValue = {
      preset: 'Custom',
      customStart: '2025-12-10',
      customEnd: '2025-12-20',
      presetBeforeCustom: 'Y',
      drinkTypeFilter: [],
    };

    renderProvider();
    expect(getCtx().range.preset).toBe('Custom');

    act(() => {
      getCtx().revertFromCustom();
    });

    expect(getCtx().range.preset).toBe('Y');
    expect(getCtx().range.start.getFullYear()).toBe(2025);
  });

  it('revertFromCustom falls back to the default preset when none was remembered', () => {
    mockOnyxValue = {
      preset: 'Custom',
      customStart: '2025-12-10',
      customEnd: '2025-12-20',
      drinkTypeFilter: [],
    };

    renderProvider();

    act(() => {
      getCtx().revertFromCustom();
    });

    expect(getCtx().range.preset).toBe('M');
  });

  it('does not widen the calendar-depth lever past the earliest session for an All + comparison range', () => {
    mockOnyxValue = undefined; // monthsLoaded resolves to 0

    renderProvider();

    act(() => {
      getCtx().setRange({preset: 'All'});
    });
    act(() => {
      getCtx().setComparison('previous-period');
    });

    // earliest_session_at ≈ 2023-11-14, now = 2026-05-15 → 30 calendar months.
    // Without the earliest clamp the previous-period window sits a full span
    // (~30 months) *before* the first session, which would request ~60 months.
    const calendarWidens = merge.mock.calls.filter(
      ([key]) => key === 'sessionsCalendarMonthsByUserID_u1',
    );
    expect(calendarWidens.length).toBeGreaterThan(0);
    const deepestRequested = Math.max(
      ...calendarWidens.map(([, value]) => value as number),
    );
    expect(deepestRequested).toBe(30);
  });
});

describe('StatsContextProvider goes by days', () => {
  const day = (date: Date | undefined) => date && format(date, 'yyyy-MM-dd');
  const days = () => {
    const {start, end} = getCtx().range;
    return [day(start), day(end)];
  };

  // Without `now`, which stands in for today.
  function renderToday() {
    render(
      <StatsContextProvider>
        <Probe />
      </StatsContextProvider>,
    );
  }

  beforeEach(() => {
    // 15 June from Los Angeles to Auckland, 16 June on Kiritimati.
    jest.useFakeTimers({now: Date.parse('2026-06-15T10:30:00Z')});
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it('moves on with the day without a restart, and only then', () => {
    renderToday();
    expect(days()).toEqual(['2026-06-01', '2026-06-15']);
    const {range} = getCtx();

    act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
    expect(getCtx().range).toBe(range);

    jest.setSystemTime(new Date(2026, 6, 1, 9));
    act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
    expect(days()).toEqual(['2026-07-01', '2026-07-01']);
  });

  it('reaches to the same last day as the calendar', () => {
    mockSessions = {
      u1: {
        s1: {
          start_time: Date.parse('2026-06-15T10:15:00Z'),
          timezone: 'Pacific/Kiritimati',
        },
      },
    };
    renderToday();
    expect(days()).toEqual(['2026-06-01', '2026-06-16']);
  });

  it("starts 'All' on the first session's own day", () => {
    const first = Date.parse('2026-03-01T10:15:00Z');
    mockUserData = {userID: 'u1', earliest_session_at: first};
    mockSessions = {
      u1: {
        echo: {timezone: 'UTC'},
        s1: {start_time: first, timezone: 'Pacific/Pago_Pago'},
      },
    };
    mockOnyxValue = {preset: 'All', drinkTypeFilter: []};
    renderToday();
    expect(days()).toEqual(['2026-02-28', '2026-06-15']);
  });

  it('has the last day of a stored custom range whole', () => {
    mockOnyxValue = {
      preset: 'Custom',
      customStart: '2026-01-10',
      customEnd: '2026-02-20',
      drinkTypeFilter: [],
    };
    renderToday();
    expect(getCtx().range.start).toEqual(new Date(2026, 0, 10));
    expect(getCtx().range.end).toEqual(endOfDay(new Date(2026, 1, 20)));
  });

  describe('on 31 December, with a session on 1 January already', () => {
    beforeEach(() => {
      // 31 December from Los Angeles to Auckland.
      jest.setSystemTime(Date.parse('2026-12-31T10:30:00Z'));
      mockUserData = {
        userID: 'u1',
        earliest_session_at: new Date(2024, 2, 1, 12).getTime(),
      };
      mockSessions = {
        u1: {
          s1: {
            start_time: Date.parse('2026-12-31T10:15:00Z'),
            timezone: 'Pacific/Kiritimati',
          },
        },
      };
    });

    it.each([
      {
        preset: 'W',
        current: ['2026-12-28', '2027-01-01'],
        before: '2026-12-27',
      },
      {
        preset: 'M',
        current: ['2026-12-01', '2026-12-31'],
        before: '2026-11-30',
      },
      {
        preset: '6M',
        current: ['2026-06-30', '2027-01-01'],
        before: '2026-06-29',
      },
      {
        preset: 'Y',
        current: ['2026-01-01', '2026-12-31'],
        before: '2025-12-31',
      },
    ] as const)(
      '$preset is the one today is in, and the one before it is next to it',
      ({preset, current, before}) => {
        renderToday();
        act(() => getCtx().setRange({preset}));
        act(() => getCtx().setComparison('previous-period'));
        expect(days()).toEqual(current);
        expect(getCtx().range.isLatest).toBe(true);
        expect(day(getCtx().comparisonRange?.end)).toBe(before);

        act(() => getCtx().goToPreviousPeriod());
        expect(days().at(1)).toBe(before);
      },
    );

    it('All reaches to the last day', () => {
      renderToday();
      act(() => getCtx().setRange({preset: 'All'}));
      expect(days()).toEqual(['2024-03-01', '2027-01-01']);
    });

    it('leaves a custom range in December for December', () => {
      renderToday();
      act(() =>
        getCtx().setRange({
          preset: 'Custom',
          start: new Date(2026, 11, 10),
          end: endOfDay(new Date(2026, 11, 12)),
        }),
      );
      act(() => getCtx().revertFromCustom());
      expect(days()).toEqual(['2026-12-01', '2026-12-31']);
      expect(getCtx().range.isLatest).toBe(true);
    });

    it('goes on to January at midnight', () => {
      renderToday();
      jest.setSystemTime(new Date(2027, 0, 1, 0, 0, 1));
      act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
      expect(days()).toEqual(['2027-01-01', '2027-01-01']);
    });
  });
});
