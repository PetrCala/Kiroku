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
import React, {useState} from 'react';
import {render, screen, fireEvent} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import SessionDrinkList from '@components/DrinkingSessionWindow/SessionDrinkList';
import type {SessionDrinkListProps} from '@components/DrinkingSessionWindow/SessionDrinkList';
import * as DS from '@userActions/DrinkingSession';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

jest.mock('@userActions/DrinkingSession', () => ({
  removeSessionEntry: jest.fn(),
  editSessionEntry: jest.fn(),
}));
jest.mock('@userActions/DrinkRemoval', () => ({
  holdDrinkRemoval: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  claimEntries: jest.fn(),
  declineEntry: jest.fn(),
  hasRoomToClaim: jest.fn(() => true),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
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
    getOverlappingItemStyle: () => ({}),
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

// A face is a picture; the row only owes it the right person.
jest.mock('@components/ProfileImage', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({photoUrl}: {photoUrl?: string}) => (
      <View testID={`face-${photoUrl ?? ''}`} />
    ),
  };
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
      entries: [entry],
      round,
      onRemove,
      onRemoveRound,
      onHandOn,
      onClaim,
    }: {
      isVisible: boolean;
      entries: Array<{id: string}>;
      round?: {id: string};
      onRemove: (entry: {id: string}) => void;
      onRemoveRound: (round: {id: string}) => void;
      onHandOn: (entry: {id: string}, kind: string) => void;
      onClaim: (entry: {id: string}) => void;
    }) =>
      isVisible && (entry ?? round) ? (
        <View testID={`sheet-${entry?.id ?? 'none'}`}>
          {!!round && (
            <TouchableOpacity
              accessibilityRole="button"
              testID={`sheet-remove-round-${round.id}`}
              onPress={() => onRemoveRound(round)}
            />
          )}
          <TouchableOpacity
            accessibilityRole="button"
            testID="sheet-decline"
            onPress={() => entry && onHandOn(entry, 'drinkDeclined')}
          />
          <TouchableOpacity
            accessibilityRole="button"
            testID="sheet-give"
            onPress={() => entry && onHandOn(entry, 'drinkGiven')}
          />
          <TouchableOpacity
            accessibilityRole="button"
            testID="sheet-claim"
            onPress={() => entry && onClaim(entry)}
          />
          <TouchableOpacity
            accessibilityRole="button"
            testID="sheet-remove"
            onPress={() => entry && onRemove(entry)}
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

// The whole-session sheet is a modal. The list owes it every drink and a
// working swipe, and has to wait for it to finish closing before it opens the
// drink picked in it, so the stand-in lets a test say when that is.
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
      items,
      onItemPress,
      onItemRemove,
      onModalHide,
    }: {
      isVisible: boolean;
      items: Array<{id: string}>;
      onItemPress: (item: {id: string}) => void;
      onItemRemove: (item: {id: string}) => void;
      onModalHide?: () => void;
    }) => (
      <View>
        {!!isVisible && (
          <View testID="drinks-sheet">
            {items.map(item => (
              <View key={item.id}>
                <TouchableOpacity
                  accessibilityRole="button"
                  testID={`drinks-sheet-entry-${item.id}`}
                  onPress={() => onItemPress(item)}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  testID={`swipe-drinks-sheet-entry-${item.id}`}
                  onPress={() => onItemRemove(item)}
                />
              </View>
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

type ListProps = Omit<
  SessionDrinkListProps,
  | 'isAllDrinksVisible'
  | 'onAllDrinksVisibilityChange'
  | 'onUndoOffer'
  | 'undoOffer'
  | 'onUndo'
> &
  Partial<Pick<SessionDrinkListProps, 'onUndoOffer'>>;

/** The list, with the sheet's state held for it the way the screen holds it */
function List(props: ListProps) {
  const [isAllDrinksVisible, setIsAllDrinksVisible] = useState(false);
  return (
    <SessionDrinkList
      onUndoOffer={jest.fn()}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      isAllDrinksVisible={isAllDrinksVisible}
      onAllDrinksVisibilityChange={setIsAllDrinksVisible}
      undoOffer={null}
      onUndo={jest.fn()}
    />
  );
}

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
      <List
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
      <List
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

  it("says when a drink's sheet opens and when it is gone", () => {
    const onDrinkSheetVisibilityChange = jest.fn();
    const {rerender} = render(
      <List
        session={session({a: drinkEntry(), b: drinkEntry()})}
        onDrinkSheetVisibilityChange={onDrinkSheetVisibilityChange}
      />,
    );

    fireEvent.press(screen.getByTestId('timeline-entry-a'));
    expect(onDrinkSheetVisibilityChange).toHaveBeenLastCalledWith(true);

    // Its drink was removed on another device: nothing closed the sheet, but
    // it isn't there any more.
    rerender(
      <List
        session={session({b: drinkEntry()})}
        onDrinkSheetVisibilityChange={onDrinkSheetVisibilityChange}
      />,
    );
    expect(onDrinkSheetVisibilityChange).toHaveBeenLastCalledWith(false);
  });

  it('shows as many rows as it is given room for', () => {
    render(
      <List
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
      render(<List session={session(entries)} visibleCount={2} />);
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
      render(<List session={session(entries)} />);
      expect(rowsStyle()).toHaveProperty('justifyContent', 'flex-end');
      const rowIds = screen
        .getAllByTestId(/^timeline-entry-/)
        .map(row => (row.props as {testID: string}).testID);
      expect(rowIds.at(-1)).toBe(`timeline-entry-e${drinks - 1}`);
    },
  );

  it('leaves the empty hint at the top', () => {
    render(<List session={session({})} />);
    expect(rowsStyle()).not.toHaveProperty('justifyContent');
  });

  it('has no door while every drink is in sight', () => {
    render(
      <List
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
      <List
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
      <List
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
    render(<List session={session({gone: drinkEntry({deleted: true})})} />);
    expect(screen.queryByTestId('timeline-entry-gone')).toBeNull();
    expect(screen.getByTestId('session-timeline-empty')).toBeTruthy();
  });

  it('shows each entry time on the session timezone, not the device', () => {
    render(<List session={session({e1: drinkEntry()})} />);
    // 20:00 UTC is 21:00 in Prague; a device-local render would show another
    // hour depending on where the test runs.
    expect(screen.getByText('21:00')).toBeTruthy();
  });

  it('points out a watch drink and stays quiet about a phone one', () => {
    render(
      <List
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
      <List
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
      <List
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
    const onUndoOffer = jest.fn();
    render(
      <List
        session={session({
          older: drinkEntry(),
          newer: drinkEntry({ts: START + 60_000}),
        })}
        onUndoOffer={onUndoOffer}
      />,
    );

    fireEvent.press(screen.getByTestId('swipe-timeline-entry-older'));

    // The OLDER entry, which "remove from latest" could never have reached.
    expect(DS.removeSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.removeSessionEntry).toHaveBeenCalledWith('-Nsession1', 'older');
    // The caller gets the whole drink, which is what an undo logs again.
    expect(onUndoOffer).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'drinkRemoved',
        entry: expect.objectContaining({
          id: 'older',
          key: 'beer',
          ts: START,
        }),
      }),
    );
  });

  it('opens the sheet for the tapped entry, and its Remove takes that entry out', () => {
    const onUndoOffer = jest.fn();
    render(
      <List
        session={session({
          older: drinkEntry(),
          newer: drinkEntry({ts: START + 60_000}),
        })}
        onUndoOffer={onUndoOffer}
      />,
    );
    expect(screen.queryByTestId(/^sheet-/)).toBeNull();

    fireEvent.press(screen.getByTestId('timeline-entry-newer'));
    expect(screen.getByTestId('sheet-newer')).toBeTruthy();
    expect(DS.removeSessionEntry).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('sheet-remove'));
    expect(DS.removeSessionEntry).toHaveBeenCalledWith('-Nsession1', 'newer');
    expect(onUndoOffer).toHaveBeenCalledWith(
      expect.objectContaining({id: 'newer'}),
    );
    expect(screen.queryByTestId('sheet-newer')).toBeNull();
  });

  it('removes a drink swiped in the whole session, and leaves that sheet open', () => {
    const onUndoOffer = jest.fn();
    render(
      <List
        session={session({
          first: drinkEntry(),
          second: drinkEntry({ts: START + 60_000}),
          third: drinkEntry({ts: START + 120_000}),
          fourth: drinkEntry({ts: START + 180_000}),
        })}
        onUndoOffer={onUndoOffer}
      />,
    );
    fireEvent.press(screen.getByTestId('session-drinks-door'));

    // A drink the strip does not show: only the sheet can reach it.
    fireEvent.press(screen.getByTestId('swipe-drinks-sheet-entry-first'));

    expect(DS.removeSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.removeSessionEntry).toHaveBeenCalledWith('-Nsession1', 'first');
    expect(onUndoOffer).toHaveBeenCalledTimes(1);
    expect(onUndoOffer).toHaveBeenCalledWith(
      expect.objectContaining({kind: 'drinkRemoved', id: 'first'}),
    );
    expect(screen.getByTestId('drinks-sheet')).toBeTruthy();
  });

  it('marks only the drink just added', () => {
    render(
      <List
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

  describe('in a shared session', () => {
    const JANA = 'uid-jana';

    function sharedDoc(
      entries: Record<string, SessionEntry>,
      hostID = JANA,
    ): SharedSession {
      return {
        schema_version: CONST.SESSION.SCHEMA_VERSION,
        visibility: CONST.SESSION.VISIBILITY.FRIENDS,
        start_time: START,
        end_time: START,
        ongoing: true,
        timezone: 'Europe/Prague',
        admin_uid: hostID,
        members: {
          [UID]: {
            role: CONST.SESSION.MEMBER_ROLE.ADMIN,
            status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
          },
          [JANA]: {
            role: CONST.SESSION.MEMBER_ROLE.MEMBER,
            status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
          },
        },
        member_profiles: {
          [JANA]: {display_name: 'Jana', photo_url: 'jana.jpg'},
        },
        entries,
      };
    }

    const mine = drinkEntry();
    const janas = drinkEntry({
      ts: START + 60_000,
      author_uid: JANA,
      target_uid: JANA,
    });

    it('shows everyone’s drinks, each marked with who had it', () => {
      render(
        <List
          session={session({mine})}
          sharedSession={sharedDoc({mine, janas})}
          userID={UID}
        />,
      );
      expect(
        screen.getByText(/sharedSessionLive\.drinkOwner\.you/),
      ).toBeTruthy();
      expect(screen.getByText(/Jana/)).toBeTruthy();
      expect(screen.getByTestId('face-jana.jpg')).toBeTruthy();
    });

    it('lets the user open and swipe away only their own drinks', () => {
      render(
        <List
          session={session({mine})}
          sharedSession={sharedDoc({mine, janas})}
          userID={UID}
        />,
      );
      expect(screen.getByTestId('swipe-timeline-entry-mine')).toBeTruthy();
      expect(screen.queryByTestId('swipe-timeline-entry-janas')).toBeNull();

      fireEvent.press(screen.getByTestId('timeline-entry-janas'));
      expect(screen.queryByTestId('sheet-janas')).toBeNull();

      fireEvent.press(screen.getByTestId('timeline-entry-mine'));
      expect(screen.getByTestId('sheet-mine')).toBeTruthy();
    });

    it("lets the host open anyone's drink, and holds its removal for the undo", () => {
      const onUndoOffer = jest.fn();
      render(
        <List
          session={session({mine})}
          sharedSession={sharedDoc({mine, janas}, UID)}
          userID={UID}
          onUndoOffer={onUndoOffer}
        />,
      );
      // Not with a swipe: it is someone else's evening.
      expect(screen.queryByTestId('swipe-timeline-entry-janas')).toBeNull();
      fireEvent.press(screen.getByTestId('timeline-entry-janas'));
      fireEvent.press(screen.getByTestId('sheet-remove'));

      expect(DrinkRemoval.holdDrinkRemoval).toHaveBeenCalledWith(
        '-Nsession1',
        'janas',
        ['janas'],
      );
      expect(DS.removeSessionEntry).not.toHaveBeenCalled();
      expect(onUndoOffer).toHaveBeenCalledWith(
        expect.objectContaining({kind: 'drinkRemoved', isHeld: true}),
      );
    });

    it('lets the user take back the last drink left of their round', () => {
      const last = drinkEntry({target_uid: JANA, round_id: '-Nround9'});
      render(
        <List
          session={session({mine})}
          sharedSession={sharedDoc({mine, last})}
          userID={UID}
        />,
      );
      fireEvent.press(screen.getByTestId('swipe-timeline-entry-last'));
      expect(DrinkRemoval.holdDrinkRemoval).toHaveBeenCalledWith(
        '-Nsession1',
        'last',
        ['last'],
      );
    });

    describe('with drinks nobody has claimed', () => {
      const free = drinkEntry({
        ts: START + 90_000,
        author_uid: JANA,
        target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET,
        count: 2,
      });

      function renderFree(isLive = true) {
        const onUndoOffer = jest.fn();
        render(
          <List
            session={{...session({mine}), ongoing: isLive}}
            sharedSession={{...sharedDoc({mine, free}), ongoing: isLive}}
            userID={UID}
            onUndoOffer={onUndoOffer}
          />,
        );
        return onUndoOffer;
      }

      it('counts them in the header, and leads to them', () => {
        renderFree();
        expect(
          screen.getByText('sharedSessionClaims.toClaim:{"count":2}'),
        ).toBeTruthy();
        fireEvent.press(screen.getByTestId('session-claim-door'));
        expect(Navigation.navigate).toHaveBeenCalledWith(
          ROUTES.DRINKING_SESSION_CLAIM.getRoute('-Nsession1'),
        );
      });

      it('claims one from its own row', () => {
        const onUndoOffer = renderFree();
        fireEvent.press(screen.getByTestId('timeline-entry-free'));
        fireEvent.press(screen.getByTestId('sheet-claim'));
        expect(SharedSessionOps.claimEntries).toHaveBeenCalledWith(
          '-Nsession1',
          ['free'],
        );
        expect(onUndoOffer).not.toHaveBeenCalled();
      });

      it('says so when it would go over the limit', () => {
        jest.mocked(SharedSessionOps.hasRoomToClaim).mockReturnValueOnce(false);
        const onUndoOffer = renderFree();
        fireEvent.press(screen.getByTestId('timeline-entry-free'));
        fireEvent.press(screen.getByTestId('sheet-claim'));
        expect(SharedSessionOps.claimEntries).not.toHaveBeenCalled();
        expect(onUndoOffer).toHaveBeenCalledWith(
          expect.objectContaining({kind: 'claimRefused'}),
        );
      });

      // A claim made under an open edit would be undone by its Save.
      it('leaves them alone where an ended session is edited', () => {
        renderFree(false);
        expect(screen.queryByTestId('session-claim-door')).toBeNull();
        fireEvent.press(screen.getByTestId('timeline-entry-free'));
        expect(screen.queryByTestId('sheet-free')).toBeNull();
      });
    });

    it('has no way to claim with nothing to claim, or in a solo session', () => {
      render(
        <List
          session={session({mine})}
          sharedSession={sharedDoc({mine, janas})}
          userID={UID}
        />,
      );
      expect(screen.queryByTestId('session-claim-door')).toBeNull();
      screen.unmount();
      render(<List session={session({mine})} userID={UID} />);
      expect(screen.queryByTestId('session-claim-door')).toBeNull();
    });

    // A round is one tap for many people, so it is one row: Jana's, for her,
    // the user and one who isn't here yet.
    const ROUND = '-Nround1';
    function roundOf(authorID: string): Record<string, SessionEntry> {
      const inRound = {
        ts: START + 120_000,
        author_uid: authorID,
        round_id: ROUND,
      };
      return {
        roundMine: drinkEntry({...inRound, target_uid: UID}),
        roundJanas: drinkEntry({...inRound, target_uid: JANA}),
        roundFree: drinkEntry({
          ...inRound,
          target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET,
        }),
      };
    }

    function renderRound(authorID: string, onUndoOffer = jest.fn()) {
      const round = roundOf(authorID);
      render(
        <List
          session={session({mine, roundMine: round.roundMine})}
          sharedSession={sharedDoc({mine, janas, ...round})}
          userID={UID}
          onUndoOffer={onUndoOffer}
        />,
      );
      return onUndoOffer;
    }

    it('shows a round as one row, with everyone it was for', () => {
      renderRound(JANA);

      const rowIds = screen
        .getAllByTestId(/^timeline-entry-/)
        .map(row => (row.props as {testID: string}).testID);
      expect(rowIds).toEqual([
        'timeline-entry-mine',
        'timeline-entry-janas',
        `timeline-entry-${ROUND}`,
      ]);
      expect(screen.getByText(/entryMultiplier:{"count":3}/)).toBeTruthy();
      expect(
        screen.getByTestId(`details-timeline-entry-${ROUND}`).props.children,
      ).toBe(
        'sharedSessionTable.roundBy:{"displayName":"Jana"} · sharedSessionTable.unclaimedCount:{"count":1}',
      );
    });

    it("removes the user's whole round with one swipe, and offers one undo", () => {
      const onUndoOffer = renderRound(UID);

      fireEvent.press(screen.getByTestId(`swipe-timeline-entry-${ROUND}`));

      expect(DrinkRemoval.holdDrinkRemoval).toHaveBeenCalledTimes(1);
      expect(DrinkRemoval.holdDrinkRemoval).toHaveBeenCalledWith(
        '-Nsession1',
        ROUND,
        ['roundFree', 'roundJanas', 'roundMine'],
      );
      expect(DS.removeSessionEntry).not.toHaveBeenCalled();
      expect(onUndoOffer).toHaveBeenCalledTimes(1);
      expect(onUndoOffer).toHaveBeenCalledWith(
        expect.objectContaining({kind: 'roundRemoved', id: ROUND}),
      );
    });

    it("holds the removal of the user's own drink in a round, so an undo keeps it there", () => {
      const onUndoOffer = renderRound(UID);

      fireEvent.press(screen.getByTestId(`timeline-entry-${ROUND}`));
      fireEvent.press(screen.getByTestId('sheet-remove'));

      expect(DrinkRemoval.holdDrinkRemoval).toHaveBeenCalledWith(
        '-Nsession1',
        'roundMine',
        ['roundMine'],
      );
      expect(DS.removeSessionEntry).not.toHaveBeenCalled();
      expect(onUndoOffer).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'drinkRemoved',
          id: 'roundMine',
          isHeld: true,
        }),
      );
    });

    it("keeps someone else's round from being swiped away, and opens the user's drink in it", () => {
      const onUndoOffer = renderRound(JANA);
      expect(screen.queryByTestId(`swipe-timeline-entry-${ROUND}`)).toBeNull();

      fireEvent.press(screen.getByTestId(`timeline-entry-${ROUND}`));
      fireEvent.press(screen.getByTestId('sheet-decline'));

      expect(SharedSessionOps.declineEntry).toHaveBeenCalledWith(
        '-Nsession1',
        'roundMine',
      );
      expect(onUndoOffer).toHaveBeenCalledWith(
        expect.objectContaining({kind: 'drinkDeclined', id: 'roundMine'}),
      );
      expect(screen.queryByTestId('sheet-roundMine')).toBeNull();
    });

    it('declines a drink someone else logged when it is swiped, and never deletes it', () => {
      const forMe = drinkEntry({author_uid: JANA});
      render(
        <List
          session={session({forMe})}
          sharedSession={sharedDoc({forMe, janas})}
          userID={UID}
        />,
      );
      fireEvent.press(screen.getByTestId('swipe-timeline-entry-forMe'));

      expect(SharedSessionOps.declineEntry).toHaveBeenCalledWith(
        '-Nsession1',
        'forMe',
      );
      expect(DS.removeSessionEntry).not.toHaveBeenCalled();
    });

    it('gives a drink of the user to the table', () => {
      const onUndoOffer = renderRound(JANA);
      fireEvent.press(screen.getByTestId('timeline-entry-mine'));
      fireEvent.press(screen.getByTestId('sheet-give'));

      expect(SharedSessionOps.declineEntry).toHaveBeenCalledWith(
        '-Nsession1',
        'mine',
      );
      expect(onUndoOffer).toHaveBeenCalledWith(
        expect.objectContaining({kind: 'drinkGiven', id: 'mine'}),
      );
    });

    it('is the user’s own list until the device holds the shared session', () => {
      render(<List session={session({mine})} userID={UID} />);
      expect(screen.getByTestId('timeline-entry-mine')).toBeTruthy();
      expect(screen.queryByText(/sharedSessionLive/)).toBeNull();
    });
  });
});
