/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A session's row in a list of another person's days, or of the sessions behind
 * a statistic: what it says, and that it opens nothing.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import DrinkingSessionOverview from '@components/DrinkingSessionOverview';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getColorAccentRowStyle: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
const mockPreferences = {
  drinks_to_units: {beer: 1, wine: 1.5},
  units_to_colors: {yellow: 3, orange: 6},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});

const session = {
  schema_version: 2,
  name: 'Advent market',
  type: CONST.SESSION.TYPES.LIVE,
  // 20:14 in Prague.
  start_time: Date.UTC(2026, 11, 11, 19, 14),
  end_time: Date.UTC(2026, 11, 11, 22),
  timezone: 'Europe/Prague',
  entries: {
    e1: {
      ts: Date.UTC(2026, 11, 11, 19, 14),
      key: 'beer',
      count: 4,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: 'me',
      target_uid: 'me',
      created_at: Date.UTC(2026, 11, 11, 19, 14),
    },
  },
} as unknown as DrinkingSession;

const drinkProfile = buildDrinkProfile(undefined);

function renderRow(shown: DrinkingSession) {
  return render(
    <DrinkingSessionOverview session={shown} drinkProfile={drinkProfile} />,
  );
}

describe('DrinkingSessionOverview', () => {
  it('says which session it is, its units and when it started', () => {
    renderRow(session);
    expect(screen.getByText('Advent market')).toBeTruthy();
    expect(screen.getByText(/common\.units.*4.*20:14/)).toBeTruthy();
  });

  it('leaves out the time of a session logged after the fact', () => {
    renderRow({...session, type: CONST.SESSION.TYPES.EDIT});
    expect(screen.queryByText(/20:14/)).toBeNull();
  });
});
