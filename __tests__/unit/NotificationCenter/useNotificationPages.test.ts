/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import useNotificationPages from '@hooks/useNotificationPages';
import {openNotifications} from '@userActions/NotificationCenter';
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
  let resolve: (hasArrived: boolean) => void = () => {};
  mockedOpen.mockReturnValueOnce(
    new Promise<boolean>(res => {
      resolve = res;
    }),
  );
  return (hasArrived: boolean) => act(async () => resolve(hasArrived));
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

beforeEach(() => {
  mockIsOffline = false;
  mockedOpen.mockReset();
  mockedOpen.mockResolvedValue(true);
});

describe('the first page', () => {
  it('is not read again when the device has a list', async () => {
    const {result} = await render(props());
    expect(mockedOpen).not.toHaveBeenCalled();
    expect(result.current.firstRead).toBe('done');
  });

  it('is read once storage says there is none', async () => {
    const answer = defer();
    const {result, update} = await render(
      props({data: undefined, isLoaded: false, rowCount: 0}),
    );
    expect(mockedOpen).not.toHaveBeenCalled();
    await update(props({data: undefined, rowCount: 0}));
    expect(mockedOpen.mock.calls).toEqual([[undefined]]);
    expect(result.current.firstRead).toBe('pending');
    await answer(true);
    expect(result.current.firstRead).toBe('done');
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('fails once, and is read again when asked to', async () => {
    mockedOpen.mockResolvedValueOnce(false);
    const {result} = await render(props({data: undefined, rowCount: 0}));
    expect(result.current.firstRead).toBe('failed');
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    await act(() => result.current.refresh());
    expect(mockedOpen).toHaveBeenCalledTimes(2);
    expect(result.current.firstRead).toBe('done');
  });

  it('waits for a connection', async () => {
    mockIsOffline = true;
    const {update} = await render(props({data: undefined, rowCount: 0}));
    expect(mockedOpen).not.toHaveBeenCalled();
    mockIsOffline = false;
    act(() => mockOnReconnect?.());
    await update(props({data: undefined, rowCount: 0}));
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });
});

describe('older pages', () => {
  it('come at the end of the list, one at a time', async () => {
    const answer = defer();
    const {result} = await render(props({data: page('c1')}));
    expect(mockedOpen).not.toHaveBeenCalled();
    await act(async () => {
      result.current.loadMore();
      result.current.loadMore();
    });
    expect(mockedOpen.mock.calls).toEqual([['c1']]);
    expect(result.current.isLoadingMore).toBe(true);
    await answer(true);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('stop at the last one', async () => {
    const {result} = await render(props({data: page()}));
    await act(async () => result.current.loadMore());
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it('keep coming while they bring too few rows', async () => {
    // Twenty answered requests are twenty records and no row.
    const {update} = await render(props({data: page('c1'), rowCount: 0}));
    expect(mockedOpen.mock.calls).toEqual([['c1']]);
    await update(props({data: page('c2'), rowCount: 0}));
    expect(mockedOpen.mock.calls).toEqual([['c1'], ['c2']]);
    await update(props({data: page('c3'), rowCount: 15}));
    expect(mockedOpen).toHaveBeenCalledTimes(2);
  });

  it('do not repeat by themselves after a failure', async () => {
    mockedOpen.mockResolvedValue(false);
    const {result, update} = await render(
      props({data: page('c1'), rowCount: 0}),
    );
    await update(props({data: page('c1'), rowCount: 1}));
    expect(mockedOpen).toHaveBeenCalledTimes(1);
    // The user scrolling to the end is a reason to try again.
    await act(async () => result.current.loadMore());
    expect(mockedOpen).toHaveBeenCalledTimes(2);
  });

  it('are not asked for while offline', async () => {
    mockIsOffline = true;
    const {result} = await render(props({data: page('c1')}));
    await act(async () => result.current.loadMore());
    expect(mockedOpen).not.toHaveBeenCalled();
  });
});

it('refreshes after the read already on its way', async () => {
  const answer = defer();
  const {result} = await render(props({data: page('c1')}));
  await act(async () => result.current.loadMore());
  let hasEnded = false;
  await act(async () => {
    result.current.refresh().then(() => {
      hasEnded = true;
    });
  });
  expect(mockedOpen.mock.calls).toEqual([['c1']]);
  expect(hasEnded).toBe(false);
  await answer(true);
  expect(mockedOpen.mock.calls).toEqual([['c1'], [undefined]]);
  expect(hasEnded).toBe(true);
});
