/* eslint-disable @typescript-eslint/naming-convention -- jest mock keys */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import StatsContextProvider from '@components/StatsContextProvider';
import useStatsContext from '@hooks/useStatsContext';
import type {StatsContextValue} from '@components/StatsContextProvider';

let mockOnyxValue: unknown;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    merge: jest.fn(() => Promise.resolve()),
    connect: jest.fn(() => 0),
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
  default: () => ({userID: 'u1', earliest_session_at: 1_700_000_000_000}),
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

const NOW = new Date('2026-05-15T12:00:00Z');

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
    const start = new Date('2026-01-10T00:00:00Z');
    const end = new Date('2026-02-20T23:59:59Z');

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
    const customStart = new Date('2026-01-10T00:00:00Z');
    const customEnd = new Date('2026-01-20T23:59:59Z');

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
    const customStart = new Date('2025-12-10T00:00:00Z');
    const customEnd = new Date('2025-12-20T23:59:59Z');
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
