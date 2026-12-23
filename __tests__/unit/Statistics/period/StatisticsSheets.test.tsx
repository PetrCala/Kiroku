/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** What a sheet says about the bar that opened it. */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import * as Localize from '@libs/Localize';
import {
  buildLedger,
  getPeriod,
  hoursOfDay,
  toDayNumber,
} from '@libs/Statistics/ledger';
import StatisticsSheets from '@screens/Statistics/period/sheets/StatisticsSheets';
import type {OpenSheet} from '@screens/Statistics/period/sheets/StatisticsSheets';
import createStatisticsWords from '@screens/Statistics/period/words';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {DrinkingSession} from '@src/types/onyx';

const mockTranslate = (key: TranslationPaths, ...params: never[]) =>
  Localize.translate(CONST.LOCALES.EN, key, ...params);

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));
jest.mock('@screens/Statistics/period/sheets/StatisticsSheet', () => {
  const {Text, View} = require('react-native') as Record<
    'Text' | 'View',
    React.ComponentType<Record<string, unknown>>
  >;
  return {
    __esModule: true,
    default: ({
      title,
      subtitle,
      children,
    }: {
      title: string;
      subtitle?: string;
      children: React.ReactNode;
    }) => (
      <View>
        <Text testID="sheet">{`${title}: ${subtitle}`}</Text>
        {children}
      </View>
    ),
  };
});
jest.mock('@screens/Statistics/period/sheets/SessionList', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/Statistics/period/sheets/PeriodList', () => ({
  __esModule: true,
  default: () => null,
}));
const mockDrinkDetails = jest.fn();
jest.mock('@screens/Statistics/period/sheets/DrinkDetails', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockDrinkDetails(props);
    return null;
  },
}));

const TODAY = toDayNumber('2026-12-23');
const at = (time: string) => Date.parse(`2026-12-${time}:00Z`);

/** Live evenings with beers at some hours. */
function getEvening(times: Record<string, number>): DrinkingSession {
  const drinks = Object.fromEntries(
    Object.entries(times).map(([time, beer]) => [at(time), {beer}]),
  );
  const [start] = Object.keys(times);
  return {
    type: CONST.SESSION.TYPES.LIVE,
    start_time: at(start),
    end_time: at(start) + 4 * 60 * 60 * 1000,
    ongoing: false,
    timezone: 'UTC' as DrinkingSession['timezone'],
    blackout: false,
    note: '',
    drinks,
  };
}

const LEDGER = buildLedger(
  {
    a: getEvening({'04T20:10': 5, '04T22:15': 2}),
    b: getEvening({'11T21:00': 6, '11T22:40': 1}),
    c: getEvening({'12T19:00': 3}),
  },
  {
    personId: 'me',
    drinksToUnits: {
      small_beer: 0.5,
      beer: 1,
      wine: 1,
      weak_shot: 0.5,
      strong_shot: 1,
      cocktail: 1.5,
      other: 1,
    },
    timezone: 'UTC',
  },
);
const getMonth = (offset: number) =>
  getPeriod('month', offset, {
    today: TODAY,
    weekStart: 1,
    firstDay: LEDGER.firstDay,
  });
const PERIOD = getMonth(0);
const SOURCE = {period: PERIOD, chartKey: 'month', isCut: false};
/** The history as it is on a device that lacks its beginning. */
const LOADED_PART = {
  ...LEDGER,
  days: LEDGER.days.filter(({day}) => day >= toDayNumber('2026-12-10')),
};

function open(sheet: OpenSheet, periodOnScreen = PERIOD) {
  render(
    <StatisticsSheets
      sheet={sheet}
      isVisible
      onClose={() => {}}
      ledger={LEDGER}
      loadedPart={LOADED_PART}
      period={periodOnScreen}
      options={{
        limits: {yellow: 5, orange: 10},
        weekStart: 1,
        today: TODAY,
      }}
      words={createStatisticsWords({
        translate: mockTranslate as never,
        preferredLocale: CONST.LOCALES.EN,
        today: TODAY,
      })}
      isWindowLoaded={() => true}
      onSelectPeriod={() => {}}
    />,
  );
}

it('gives an hour the units of its bar, not of its whole sessions', () => {
  const {window} = PERIOD;
  const bar = hoursOfDay(LEDGER, window).hours.find(({hour}) => hour === 22);
  expect(bar?.units).toBe(3);
  open({
    type: 'sessions',
    title: '22:00 to 23:00',
    filter: {window, hour: 22},
    source: SOURCE,
  });
  expect(screen.getByTestId('sheet')).toHaveTextContent(
    '22:00 to 23:00: 3 units in this hour, from 2 sessions',
  );
});

it('gives everything else the units of its sessions', () => {
  open({
    type: 'sessions',
    title: 'December',
    filter: {window: PERIOD.window},
    source: SOURCE,
  });
  expect(screen.getByTestId('sheet')).toHaveTextContent(
    'December: 3 sessions, 17 units',
  );
});

it('counts what the card counted that was cut', () => {
  open({
    type: 'sessions',
    title: 'December',
    filter: {window: PERIOD.window},
    source: {...SOURCE, isCut: true},
  });
  expect(screen.getByTestId('sheet')).toHaveTextContent(
    'December: 2 sessions, 10 units',
  );
});

it('opens a drink over the period of its card, not of the screen', () => {
  open({type: 'drink', drinkKey: 'beer', source: SOURCE}, getMonth(-1));
  expect(mockDrinkDetails).toHaveBeenLastCalledWith(
    expect.objectContaining({
      drinkKey: 'beer',
      period: PERIOD,
      chartKey: 'month',
      ledger: LEDGER,
    }),
  );
});
