/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's drink list: the newest drinks of the session, in the
 * order they happened, each row naming the drink it is about, with the rest
 * of the session behind a door.
 *
 * What this pins down is the thing entries buy over `drinks[timestamp]`
 * buckets. A bucket is a count with no identity, so the old UI could only say
 * "4 beers" and let you take one off the end. Here a row knows its own time,
 * serving, source and id, so a tap opens that drink and a swipe removes that
 * drink (RFC §4.3, decision 1).
 */
import React from 'react';
import {render, screen, fireEvent} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import SessionDrinkList from '@components/DrinkingSessionWindow/SessionDrinkList';
import * as DS from '@userActions/DrinkingSession';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

jest.mock('@userActions/DrinkingSession', () => ({
  removeSessionEntry: jest.fn(),
  editSessionEntry: jest.fn(),
}));

// The theme/style hooks reach the whole design system; the list only needs
// style objects to spread, so hand it empty ones. The one that bottom-aligns
// the rows keeps its value, so a test can see where the rows sit.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) => {
          if (key === 'justifyContentEnd') {
            return {justifyContent: 'flex-end'};
          }
          return typeof key === 'string' && key.startsWith('Symbol')
            ? undefined
            : {};
        },
      },
    ),
}));

jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getMinimumHeight: (minHeight: number) => ({minHeight}),
  }),
}));

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000', icon: '#000000'}),
}));

// Localize is stubbed to the key plus its params, so an assertion can name the
// string a row shows without depending on the English copy.
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="drink-icon" />};
});

// The real row is a gesture on an animated view, neither of which runs under
// jest. Stand in a row that can be pressed, plus a button that does what a
// completed swipe does.
jest.mock('@components/DrinkingSessionWindow/SwipeToRemoveRow', () => {
  const {TouchableOpacity, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
    View: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      onRemove,
      shouldFlash,
      accessibilityLabel,
      testID,
      children,
    }: {
      onPress: () => void;
      onRemove: () => void;
      shouldFlash?: boolean;
      accessibilityLabel: string;
      testID?: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <TouchableOpacity
          onPress={onPress}
          testID={testID}
          accessibilityLabel={accessibilityLabel}>
          {children}
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onRemove}
          testID={`swipe-${testID}`}
        />
        {!!shouldFlash && <View testID={`flash-${testID}`} />}
      </View>
    ),
  };
});

// The sheet drags in the modal stack. All the list owes it is the right drink
// and a working Remove.
jest.mock('@components/DrinkingSessionWindow/DrinkSheet', () => {
  const {TouchableOpacity, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
    }>;
    View: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      isVisible,
      entry,
      onRemove,
    }: {
      isVisible: boolean;
      entry?: {id: string};
      onRemove: (entry: {id: string}) => void;
    }) =>
      isVisible && entry ? (
        <View testID={`sheet-${entry.id}`}>
          <TouchableOpacity
            accessibilityRole="button"
            testID="sheet-remove"
            onPress={() => onRemove(entry)}
          />
        </View>
      ) : null,
  };
});

// The door is an ordinary pressable; the real one reaches into hover and the
// keyboard-shortcut stack.
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});

// The whole-session sheet is a modal. The list owes it every drink, and has
// to wait for it to finish closing before it opens the drink picked in it,
// so the stand-in lets a test say when that is.
jest.mock('@components/DrinkingSessionWindow/SessionDrinksSheet', () => {
  const {TouchableOpacity, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
    }>;
    View: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      isVisible,
      entries,
      onDrinkPress,
      onModalHide,
    }: {
      isVisible: boolean;
      entries: Array<{id: string}>;
      onDrinkPress: (entry: {id: string}) => void;
      onModalHide?: () => void;
    }) => (
      <View>
        {!!isVisible && (
          <View testID="drinks-sheet">
            {entries.map(entry => (
              <TouchableOpacity
                key={entry.id}
                accessibilityRole="button"
                testID={`drinks-sheet-entry-${entry.id}`}
                onPress={() => onDrinkPress(entry)}
              />
            ))}
          </View>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          testID="drinks-sheet-hidden"
          onPress={onModalHide}
        />
      </View>
    ),
  };
});

const UID = 'uid-A';
// 2023-11-14 20:00 UTC, so the Prague wall clock is 21:00.
const START = Date.UTC(2023, 10, 14, 20, 0, 0);

function drinkEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: START,
    ...overrides,
  };
}

function session(entries: Record<string, SessionEntry>): DrinkingSession {
  return {
    id: '-Nsession1',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    entries,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

/** The rows' box style, flattened from whatever list the list passes */
function rowsStyle() {
  return StyleSheet.flatten(
    (screen.getByTestId('session-drink-strip-rows').props as {style: unknown})
      .style as StyleProp<ViewStyle>,
  );
}

describe('SessionDrinkList', () => {
  it('lists the entries oldest first, whatever order the map is in', () => {
    render(
      <SessionDrinkList
        session={session({
          late: drinkEntry({ts: START + 120_000}),
          early: drinkEntry({ts: START}),
          middle: drinkEntry({ts: START + 60_000}),
        })}
      />,
    );

    const rows = screen.getAllByTestId(/^timeline-entry-/);
    const rowIds = rows.map(row => (row.props as {testID: string}).testID);
    expect(rowIds).toEqual([
      'timeline-entry-early',
      'timeline-entry-middle',
      'timeline-entry-late',
    ]);
  });

  it('keeps only the newest three in sight, with a door that counts the whole session', () => {
    render(
      <SessionDrinkList
        session={session({
          first: drinkEntry(),
          second: drinkEntry({ts: START + 60_000, count: 2}),
          third: drinkEntry({ts: START + 120_000}),
          fourth: drinkEntry({ts: START + 180_000}),
          fifth: drinkEntry({ts: START + 240_000}),
        })}
      />,
    );

    const rowIds = screen
      .getAllByTestId(/^timeline-entry-/)
      .map(row => (row.props as {testID: string}).testID);
    expect(rowIds).toEqual([
      'timeline-entry-third',
      'timeline-entry-fourth',
      'timeline-entry-fifth',
    ]);
    // Six drinks in five rows: the door counts drinks, as the totals do.
    expect(
      screen.getByText('liveSessionScreen.showAllDrinks:{"count":6}'),
    ).toBeTruthy();
  });

  it('shows as many rows as it is given room for', () => {
    render(
      <SessionDrinkList
        session={session({
          first: drinkEntry(),
          second: drinkEntry({ts: START + 60_000}),
          third: drinkEntry({ts: START + 120_000}),
        })}
        visibleCount={2}
      />,
    );
    expect(screen.queryByTestId('timeline-entry-first')).toBeNull();
    expect(screen.getByTestId('timeline-entry-second')).toBeTruthy();
    expect(screen.getByTestId('timeline-entry-third')).toBeTruthy();
    expect(screen.getByTestId('session-drinks-door')).toBeTruthy();
  });

  // What keeps the add controls still under the list: the rows' room is taken
  // whether or not there are drinks to fill it.
  it.each([0, 1, 2, 3, 5])(
    'takes the room of every row it can show with %i drinks',
    drinks => {
      const entries = Object.fromEntries(
        Array.from({length: drinks}, (_, index) => [
          `e${index}`,
          drinkEntry({ts: START + index * 60_000}),
        ]),
      );
      render(<SessionDrinkList session={session(entries)} visibleCount={2} />);
      expect(rowsStyle()).toHaveProperty(
        'minHeight',
        2 * variables.sessionDrinkRowHeight,
      );
    },
  );

  // A new drink lands on the bottom row from the very first one, so the eye
  // never has to look for it in a different place once the strip fills up.
  it.each([1, 2, 3, 5])(
    'keeps the rows at the bottom with %i drinks',
    drinks => {
      const entries = Object.fromEntries(
        Array.from({length: drinks}, (_, index) => [
          `e${index}`,
          drinkEntry({ts: START + index * 60_000}),
        ]),
      );
      render(<SessionDrinkList session={session(entries)} />);
      expect(rowsStyle()).toHaveProperty('justifyContent', 'flex-end');
      const rowIds = screen
        .getAllByTestId(/^timeline-entry-/)
        .map(row => (row.props as {testID: string}).testID);
      expect(rowIds.at(-1)).toBe(`timeline-entry-e${drinks - 1}`);
    },
  );

  it('leaves the empty hint at the top', () => {
    render(<SessionDrinkList session={session({})} />);
    expect(rowsStyle()).not.toHaveProperty('justifyContent');
  });

  it('has no door while every drink is in sight', () => {
    render(
      <SessionDrinkList
        session={session({
          first: drinkEntry(),
          second: drinkEntry({ts: START + 60_000}),
          third: drinkEntry({ts: START + 120_000}),
        })}
      />,
    );
    expect(screen.queryByTestId('session-drinks-door')).toBeNull();
  });

  it('opens a drink picked from the whole session once that sheet has gone', () => {
    render(
      <SessionDrinkList
        session={session({
          first: drinkEntry(),
          second: drinkEntry({ts: START + 60_000}),
          third: drinkEntry({ts: START + 120_000}),
          fourth: drinkEntry({ts: START + 180_000}),
        })}
      />,
    );
    expect(screen.queryByTestId('drinks-sheet')).toBeNull();

    fireEvent.press(screen.getByTestId('session-drinks-door'));
    // Every drink is in the sheet, the one the strip left out included.
    expect(screen.getByTestId('drinks-sheet-entry-first')).toBeTruthy();
    expect(screen.getByTestId('drinks-sheet-entry-fourth')).toBeTruthy();

    fireEvent.press(screen.getByTestId('drinks-sheet-entry-first'));
    // The whole-session sheet closes first. Two sheets never overlap.
    expect(screen.queryByTestId('drinks-sheet')).toBeNull();
    expect(screen.queryByTestId('sheet-first')).toBeNull();

    fireEvent.press(screen.getByTestId('drinks-sheet-hidden'));
    expect(screen.getByTestId('sheet-first')).toBeTruthy();
  });

  it('opens nothing when the whole-session sheet is just closed', () => {
    render(
      <SessionDrinkList
        session={session({
          first: drinkEntry(),
          second: drinkEntry({ts: START + 60_000}),
          third: drinkEntry({ts: START + 120_000}),
          fourth: drinkEntry({ts: START + 180_000}),
        })}
      />,
    );
    fireEvent.press(screen.getByTestId('session-drinks-door'));
    fireEvent.press(screen.getByTestId('drinks-sheet-hidden'));
    expect(screen.queryByTestId(/^sheet-/)).toBeNull();
  });

  it('leaves tombstones out, and says so when nothing is left', () => {
    render(
      <SessionDrinkList
        session={session({gone: drinkEntry({deleted: true})})}
      />,
    );
    expect(screen.queryByTestId('timeline-entry-gone')).toBeNull();
    expect(screen.getByTestId('session-timeline-empty')).toBeTruthy();
  });

  it('shows each entry time on the session timezone, not the device', () => {
    render(<SessionDrinkList session={session({e1: drinkEntry()})} />);
    // 20:00 UTC is 21:00 in Prague; a device-local render would show another
    // hour depending on where the test runs.
    expect(screen.getByText('21:00')).toBeTruthy();
  });

  it('points out a watch drink and stays quiet about a phone one', () => {
    render(
      <SessionDrinkList
        session={session({
          fromWatch: drinkEntry({source: CONST.SESSION.ENTRY_SOURCE.WATCH}),
          fromPhone: drinkEntry({ts: START + 60_000}),
        })}
      />,
    );
    expect(
      screen.getByTestId('details-timeline-entry-fromWatch').props.children,
    ).toBe('liveSessionScreen.source.watch');
    expect(screen.queryByTestId('details-timeline-entry-fromPhone')).toBeNull();
  });

  it('shows a serving the entry chose and hides one that is the default', () => {
    render(
      <SessionDrinkList
        session={session({
          custom: drinkEntry({volume_ml: 400, abv: 0.07}),
          plain: drinkEntry({ts: START + 60_000}),
        })}
      />,
    );
    // 0.07 renders as 7 percent, not 0.07.
    expect(
      screen.getByText('liveSessionScreen.serving:{"ml":400,"abv":7}'),
    ).toBeTruthy();
    expect(screen.queryByTestId('details-timeline-entry-plain')).toBeNull();
  });

  it('shows how many drinks an entry stands for only when it is more than one', () => {
    render(
      <SessionDrinkList
        session={session({
          many: drinkEntry({count: 3}),
          one: drinkEntry({ts: START + 60_000}),
        })}
      />,
    );
    expect(
      screen.getByText(/liveSessionScreen.entryMultiplier:{"count":3}/),
    ).toBeTruthy();
    expect(screen.queryByText(/entryMultiplier:{"count":1}/)).toBeNull();
  });

  it('removes the swiped entry at once, named by its id, and reports it', () => {
    const onDrinkRemoved = jest.fn();
    render(
      <SessionDrinkList
        session={session({
          older: drinkEntry(),
          newer: drinkEntry({ts: START + 60_000}),
        })}
        onDrinkRemoved={onDrinkRemoved}
      />,
    );

    fireEvent.press(screen.getByTestId('swipe-timeline-entry-older'));

    // The OLDER entry, which "remove from latest" could never have reached.
    expect(DS.removeSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.removeSessionEntry).toHaveBeenCalledWith('-Nsession1', 'older');
    // The caller gets the whole drink, which is what an undo logs again.
    expect(onDrinkRemoved).toHaveBeenCalledWith(
      expect.objectContaining({id: 'older', key: 'beer', ts: START}),
    );
  });

  it('opens the sheet for the tapped entry, and its Remove takes that entry out', () => {
    const onDrinkRemoved = jest.fn();
    render(
      <SessionDrinkList
        session={session({
          older: drinkEntry(),
          newer: drinkEntry({ts: START + 60_000}),
        })}
        onDrinkRemoved={onDrinkRemoved}
      />,
    );
    expect(screen.queryByTestId(/^sheet-/)).toBeNull();

    fireEvent.press(screen.getByTestId('timeline-entry-newer'));
    expect(screen.getByTestId('sheet-newer')).toBeTruthy();
    expect(DS.removeSessionEntry).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('sheet-remove'));
    expect(DS.removeSessionEntry).toHaveBeenCalledWith('-Nsession1', 'newer');
    expect(onDrinkRemoved).toHaveBeenCalledWith(
      expect.objectContaining({id: 'newer'}),
    );
    expect(screen.queryByTestId('sheet-newer')).toBeNull();
  });

  it('marks only the drink just added', () => {
    render(
      <SessionDrinkList
        session={session({
          older: drinkEntry(),
          newer: drinkEntry({ts: START + 60_000}),
        })}
        highlightedEntryId="newer"
      />,
    );
    expect(screen.getByTestId('flash-timeline-entry-newer')).toBeTruthy();
    expect(screen.queryByTestId('flash-timeline-entry-older')).toBeNull();
  });
});
