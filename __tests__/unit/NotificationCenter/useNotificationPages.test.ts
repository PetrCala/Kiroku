/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import useNotificationPages from '@hooks/useNotificationPages';
import {openNotifications} from '@userActions/NotificationCenter';
import type {NotificationsRead} from '@userActions/NotificationCenter';
import type {NotificationsData} from '@src/types/onyx';

let mockIsOffline = false;
let mockOnReconnect: (() => void) | undefined;

jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: ({onReconnect}: {onReconnect?: () => void} = {}) => {
    mockOnReconnect = onReconnect;
    return {isOffline: mockIsOffline};
  },
}));
jest.mock('@userActions/NotificationCenter', () => ({
  __esModule: true,
  openNotifications: jest.fn(),
}));

const mockedOpen = jest.mocked(openNotifications);

type Props = Parameters<typeof useNotificationPages>[0];

/** Without a cursor it's the last one: Onyx drops the server's `null`. */
const page = (cursor?: string): NotificationsData => ({
  items: {},
  next_cursor: cursor,
});
const props = (rest: Partial<Props> = {}): Props => ({
  data: page(),
  isLoaded: true,
  rowCount: 20,
  ...rest,
});

/** A read whose answer the test controls. */
function defer() {
  let resolve: (result: NotificationsRead) => void = () => {};
  mockedOpen.mockReturnValueOnce(
    new Promise<NotificationsRead>(res => {
      resolve = res;
    }),
  );
  return (result: NotificationsRead) => act(async () => resolve(result));
}

async function render(initialProps: Props) {
  const view = renderHook((next: Props) => useNotificationPages(next), {
    initialProps,
  });
  await act(async () => {});
  return {
    ...view,
    update: async (next: Props) => {
      view.rerender(next);
      await act(async () => {});
    },
  };
}

/** The list open, with its newest page read and that read forgotten. */
async function renderOpen(initialProps: Props) {
  const view = await render(initialProps);
  mockedOpen.mockClear();
  return view;
}

async function goOnline() {
  mockIsOffline = false;
  await act(async () => mockOnReconnect?.());
}

// The newest page has no cursor, and gets a name: `toEqual` takes a missing
// `undefined` for a match.
const NEWEST = 'the newest';
const cursors = () => mockedOpen.mock.calls.map(([before]) => before ?? NEWEST);
const NOTHING = {data: undefined, rowCount: 0};

beforeEach(() => {
  mockIsOffline = false;
  mockedOpen.mockReset();
  mockedOpen.mockResolvedValue('done');
});

describe('the newest page', () => {
  it('is read behind the list the device has', async () => {
    const answer = defer();
    const {result} = await render(props());
    expect(cursors()).toEqual([NEWEST]);
    expect(result.current).toMatchObject({
      isPending: false,
      hasReadNewest: false,
      hasFailed: false,
    });
    await answer('done');
    expect(result.current.hasReadNewest).toBe(true);
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('is waited for when storage says there is no list', async () => {
    const answer = defer();
    const {result, update} = await render(props({...NOTHING, isLoaded: false}));
    expect(mockedOpen).not.toHaveBeenCalled();
    await update(props(NOTHING));
    expect(cursors()).toEqual([NEWEST]);
    expect(result.current.isPending).toBe(true);
    await answer('done');
    expect(result.current.isPending).toBe(false);
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  // Merges made these, on a device whose app open brought no list.
  it.each([
    ['only when it was seen', {seen_at: 5}, true],
    ['only what came live', {items: {}, seen_at: 5}, false],
  ])('completes a list that holds %s', async (_name, data, isPending) => {
    const answer = defer();
    const {result} = await render(props({data, rowCount: 0}));
    expect(cursors()).toEqual([NEWEST]);
    expect(result.current.isPending).toBe(isPending);
    await answer('done');
    expect(result.current.isPending).toBe(false);
  });

  it('holds older pages back until it is here', async () => {
    const answer = defer();
    const {result} = await render(props({data: page('c1'), rowCount: 0}));
    await act(async () => result.current.loadMore());
    expect(cursors()).toEqual([NEWEST]);
    await answer('done');
    expect(cursors()).toEqual([NEWEST, 'c1']);
  });

  it('fails once, and is read again when asked to', async () => {
    mockedOpen.mockResolvedValueOnce('failed');
    const {result} = await render(props(NOTHING));
    expect(result.current).toMatchObject({isPending: false, hasFailed: true});
    expect(mockedOpen).toHaveBeenCalledTimes(1);

    const answer = defer();
    await act(async () => {
      result.current.retry();
      result.current.retry();
    });
    // Still what it was, and it says that it's trying.
    expect(result.current).toMatchObject({hasFailed: true, isRetrying: true});
    await answer('done');
    expect(result.current).toMatchObject({hasFailed: false, isRetrying: false});
    expect(cursors()).toEqual([NEWEST, NEWEST]);
  });

  it('says nothing of a failure when there is a list to show', async () => {
    mockedOpen.mockResolvedValueOnce('failed');
    const {result} = await render(props());
    expect(result.current).toMatchObject({isPending: false, hasFailed: false});
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('is read once there is a connection', async () => {
    mockIsOffline = true;
    const {update} = await render(props(NOTHING));
    expect(mockedOpen).not.toHaveBeenCalled();
    mockIsOffline = false;
    await update(props(NOTHING));
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('is read again after a failure when the connection comes back', async () => {
    mockedOpen.mockResolvedValueOnce('failed');
    const {result, update} = await render(props(NOTHING));
    mockIsOffline = true;
    await update(props(NOTHING));
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    await goOnline();
    expect(cursors()).toEqual([NEWEST, NEWEST]);
    expect(result.current.hasFailed).toBe(false);
  });

  it('is not read again for a connection when it came', async () => {
    const {update} = await render(props());
    mockIsOffline = true;
    await update(props());
    await goOnline();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });
});

describe('older pages', () => {
  it('come at the end of the list, one at a time', async () => {
    const {result} = await renderOpen(props({data: page('c1')}));
    const answer = defer();
    await act(async () => {
      result.current.loadMore();
      result.current.loadMore();
    });
    expect(cursors()).toEqual(['c1']);
    expect(result.current.isLoadingMore).toBe(true);
    await answer('done');
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('stop at the last one', async () => {
    const {result} = await renderOpen(props({data: page()}));
    await act(async () => result.current.loadMore());
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('keep coming while they bring too few rows', async () => {
    // Twenty answered requests are twenty records and no row.
    const {update} = await render(props({data: page('c1'), rowCount: 0}));
    expect(cursors()).toEqual([NEWEST, 'c1']);
    await update(props({data: page('c2'), rowCount: 0}));
    expect(cursors()).toEqual([NEWEST, 'c1', 'c2']);
    await update(props({data: page('c3'), rowCount: 15}));
    expect(mockedOpen).toHaveBeenCalledTimes(3);
  });

  it('stop after a failure until somebody asks', async () => {
    mockedOpen.mockImplementation(async before => (before ? 'failed' : 'done'));
    const {result, update} = await render(
      props({data: page('c1'), rowCount: 0}),
    );
    expect(cursors()).toEqual([NEWEST, 'c1']);
    expect(result.current.hasFailed).toBe(true);

    // Neither another row nor the end of the list is somebody asking.
    await update(props({data: page('c1'), rowCount: 1}));
    await act(async () => result.current.loadMore());
    await act(async () => result.current.loadMore());
    expect(cursors()).toEqual([NEWEST, 'c1']);

    const answer = defer();
    await act(async () => result.current.retry());
    expect(cursors()).toEqual([NEWEST, 'c1', 'c1']);
    expect(result.current).toMatchObject({hasFailed: true, isRetrying: true});
    await answer('done');
    expect(result.current).toMatchObject({hasFailed: false, isRetrying: false});
  });

  it('are asked for again after a failure on a list read afresh', async () => {
    const {result} = await renderOpen(props({data: page('c1')}));
    mockedOpen.mockResolvedValueOnce('failed');
    await act(async () => result.current.loadMore());
    expect(result.current.hasFailed).toBe(true);
    await act(() => result.current.refresh());
    expect(result.current.hasFailed).toBe(false);
    await act(async () => result.current.loadMore());
    expect(cursors()).toEqual(['c1', NEWEST, 'c1']);
  });

  it('are not asked for while offline', async () => {
    mockIsOffline = true;
    const {result} = await render(props({data: page('c1')}));
    await act(async () => result.current.loadMore());
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('are followed by the newest one when the list was replaced', async () => {
    const {result} = await renderOpen(props({data: page('c1')}));
    mockedOpen.mockResolvedValueOnce('outdated');
    await act(async () => result.current.loadMore());
    // And then on from there, for the rows the reader was after.
    expect(cursors()).toEqual(['c1', NEWEST, 'c1']);
  });
});

it('refreshes after the read already on its way', async () => {
  const {result} = await renderOpen(props({data: page('c1')}));
  const answer = defer();
  await act(async () => result.current.loadMore());
  let hasEnded = false;
  await act(async () => {
    result.current.refresh().then(() => {
      hasEnded = true;
    });
  });
  expect(cursors()).toEqual(['c1']);
  expect(hasEnded).toBe(false);
  await answer('done');
  expect(cursors()).toEqual(['c1', NEWEST]);
  expect(hasEnded).toBe(true);
});
