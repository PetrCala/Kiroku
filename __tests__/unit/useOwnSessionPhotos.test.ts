/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The user's own photos for the top of their session page. What this pins
 * down: off, the page asks for nothing and has no photo on top; on, it asks
 * once and shows the photos that are on the session, oldest first; a photo
 * keeps its place while its url may still come, and is left out once it can't
 * (offline, or the request is over without one), so the top never stands
 * empty; until the answer is in, a url one of Home's cards got for the same
 * photo is used, and dropped if its image won't load; a photo that won't load
 * from a fetched url brings one fresh fetch and is left out when that fails
 * too, however many urls it's given; a fresh fetch that fails takes only that
 * photo off the top, and leaves the photo section the urls it had; and the urls
 * are asked for again when the connection is back.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import {keepFetchedUrls} from '@components/SessionFeed/useFeedPhotos';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoUrls} from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import useOwnSessionPhotos from '@screens/DrinkingSession/useOwnSessionPhotos';
import {fetchSessionPhotoUrls} from '@userActions/SessionPhoto';
import type {SessionPhotos, SignedSessionPhotos} from '@src/types/onyx';

jest.mock('@components/SessionPhotoGallery/useSessionPhotoUrls', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@userActions/SessionPhoto', () => ({
  fetchSessionPhotoUrls: jest.fn(),
}));

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {warn: jest.fn()},
}));

/** The connection as the hook sees it, and what it asked to hear about. */
const mockNetwork: {isOffline: boolean; onReconnect?: () => void} = {
  isOffline: false,
};

jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: (options?: {onReconnect?: () => void}) => {
    mockNetwork.onReconnect = options?.onReconnect;
    return {isOffline: mockNetwork.isOffline};
  },
}));

const mockedUseUrls = jest.mocked(useSessionPhotoUrls);
const refresh = jest.fn();

const photo = (path: string, addedAt: number) => ({
  path,
  w: 4,
  h: 3,
  added_at: addedAt,
  added_by: 'me',
});
const ONE = photo('own/one.jpg', 1);
const TWO = photo('own/two.jpg', 2);

/** Listed newest first: the page shows them oldest first. */
const PHOTOS: SessionPhotos = {p2: TWO, p1: ONE};

const signed = (record: ReturnType<typeof photo>, url: string) => ({
  ...record,
  url,
  expires_at: 2e12,
});

function answer(
  photos: SignedSessionPhotos,
  isLoading = false,
  hasError = false,
) {
  const urls: SessionPhotoUrls = {photos, isLoading, hasError, refresh};
  mockedUseUrls.mockReturnValue(urls);
  return urls;
}

/** The ids on top, each with whether there's a url to show it from. */
const onTop = (photos: Array<{id: string; signed?: unknown}>) =>
  photos.map(({id, signed: urls}) => [id, !!urls]);

beforeEach(() => {
  jest.clearAllMocks();
  refresh.mockReset();
  mockNetwork.isOffline = false;
  mockNetwork.onReconnect = undefined;
});

it('asks for nothing and has no photo on top while it is off', () => {
  answer({}, true);

  const {result} = renderHook(() => useOwnSessionPhotos('s1', PHOTOS, false));

  expect(mockedUseUrls).toHaveBeenCalledWith(undefined, PHOTOS);
  expect(result.current.photos).toEqual([]);
  // The photo section then asks for itself.
  expect(result.current.urls).toBeUndefined();
});

it('shows the photos that are on the session, oldest first, with the urls it fetched', () => {
  const urls = answer({
    p1: signed(ONE, 'https://signed/one'),
    p2: signed(TWO, 'https://signed/two'),
  });

  const {result} = renderHook(() => useOwnSessionPhotos('s1', PHOTOS, true));

  expect(mockedUseUrls).toHaveBeenCalledWith('s1', PHOTOS);
  expect(result.current.photos.map(({id, signed: s}) => [id, s?.url])).toEqual([
    ['p1', 'https://signed/one'],
    ['p2', 'https://signed/two'],
  ]);
  expect(result.current.photos[0].photo).toBe(PHOTOS.p1);
  // The one answer, for the photo section.
  expect(result.current.urls).toBe(urls);
});

it('keeps the place of a photo whose url has not come yet', () => {
  // Paths nothing has asked for before: what is fetched is kept for as long
  // as the app runs, as the cards keep theirs.
  const newOne = photo('new/one.jpg', 1);
  const photos: SessionPhotos = {n1: newOne, n2: photo('new/two.jpg', 2)};
  answer({n1: signed(newOne, 'https://signed/new-one')}, true);

  const {result} = renderHook(() => useOwnSessionPhotos('s1', photos, true));

  expect(result.current.photos.map(({id, signed: s}) => [id, !!s])).toEqual([
    ['n1', true],
    ['n2', false],
  ]);
});

it('leaves out a photo the answer brought no url for', () => {
  const kept = photo('over/one.jpg', 1);
  const photos: SessionPhotos = {o1: kept, o2: photo('over/two.jpg', 2)};
  answer({o1: signed(kept, 'https://signed/over-one')});

  const {result} = renderHook(() => useOwnSessionPhotos('s1', photos, true));

  expect(onTop(result.current.photos)).toEqual([['o1', true]]);
});

it('has no photo on top when the request for the urls failed', () => {
  const photos: SessionPhotos = {f1: photo('failed/one.jpg', 1)};
  const urls = answer({}, false, true);

  const {result} = renderHook(() => useOwnSessionPhotos('s1', photos, true));

  expect(result.current.photos).toEqual([]);
  // The photo section still gets the answer, and says why.
  expect(result.current.urls).toBe(urls);
});

it('has no photo on top without a connection, and takes it when the urls come', () => {
  const offline = photo('offline/one.jpg', 1);
  const photos: SessionPhotos = {x1: offline};
  mockNetwork.isOffline = true;
  // Without a connection the request fails.
  answer({}, false, true);

  const {result, rerender} = renderHook(() =>
    useOwnSessionPhotos('s1', photos, true),
  );

  expect(result.current.photos).toEqual([]);

  // The connection is back: the urls are asked for again, and they come.
  mockNetwork.isOffline = false;
  act(() => mockNetwork.onReconnect?.());
  expect(refresh).toHaveBeenCalledTimes(1);
  answer({x1: signed(offline, 'https://signed/offline-one')});
  rerender({});

  expect(onTop(result.current.photos)).toEqual([['x1', true]]);
});

it("still shows a photo offline from a url one of Home's cards got", () => {
  const seen = photo('offline/seen.jpg', 1);
  keepFetchedUrls({s1: signed(seen, 'https://signed/seen-by-card')});
  mockNetwork.isOffline = true;
  answer({}, false, true);

  const {result} = renderHook(() =>
    useOwnSessionPhotos('s1', {s1: seen}, true),
  );

  // The image itself may be in the device's cache, which goes by the path.
  expect(result.current.photos[0].signed?.url).toBe(
    'https://signed/seen-by-card',
  );
});

it("drops a card's url whose image will not load, and the photo with it once no other can come", () => {
  const broken = photo('card/broken.jpg', 1);
  const photos: SessionPhotos = {b1: broken};
  keepFetchedUrls({b1: signed(broken, 'https://signed/broken-by-card')});
  answer({}, true);
  const {result, rerender} = renderHook(() =>
    useOwnSessionPhotos('s1', photos, true),
  );
  expect(onTop(result.current.photos)).toEqual([['b1', true]]);

  act(() => result.current.onLoadError('b1'));

  // Its place is kept for the page's own url, and nothing is fetched twice.
  expect(onTop(result.current.photos)).toEqual([['b1', false]]);
  expect(refresh).not.toHaveBeenCalled();

  // The request is over and brought none.
  answer({}, false, true);
  rerender({});

  expect(result.current.photos).toEqual([]);
});

it('has no photo for a session without one', () => {
  answer({});

  const {result} = renderHook(() => useOwnSessionPhotos('s1', undefined, true));

  expect(result.current.photos).toEqual([]);
});

it("uses a url one of Home's cards got until its own answer is in", () => {
  const cardPhoto = photo('own/card.jpg', 1);
  const fromCard: SessionPhotos = {c1: cardPhoto};
  keepFetchedUrls({c1: signed(cardPhoto, 'https://signed/by-card')});
  answer({}, true);

  const {result, rerender} = renderHook(() =>
    useOwnSessionPhotos('s1', fromCard, true),
  );

  expect(result.current.photos[0].signed?.url).toBe('https://signed/by-card');

  answer({c1: signed(cardPhoto, 'https://signed/by-page')});
  rerender({});

  expect(result.current.photos[0].signed?.url).toBe('https://signed/by-page');
});

it('fetches again once for a photo that will not load, then leaves it out', () => {
  const gone = photo('gone/one.jpg', 1);
  const fine = photo('gone/two.jpg', 2);
  const photos: SessionPhotos = {g1: gone, g2: fine};
  // The server signs a new url each time it's asked, whether the file is there
  // or not.
  let signedCount = 0;
  const answerAgain = () => {
    signedCount += 1;
    answer({
      g1: signed(gone, `https://signed/gone-${signedCount}`),
      g2: signed(fine, `https://signed/fine-${signedCount}`),
    });
  };
  answerAgain();
  refresh.mockImplementation(answerAgain);
  const {result, rerender} = renderHook(() =>
    useOwnSessionPhotos('s1', photos, true),
  );

  act(() => result.current.onLoadError('g1'));
  rerender({});

  // The fresh url is tried in the photo's own place.
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(result.current.photos.map(({signed: s}) => s?.url)).toEqual([
    'https://signed/gone-2',
    'https://signed/fine-2',
  ]);

  // Every url fails, for as long as the page is open.
  for (let round = 0; round < 5; round++) {
    act(() => result.current.onLoadError('g1'));
    rerender({});
  }

  expect(refresh).toHaveBeenCalledTimes(1);
  expect(onTop(result.current.photos)).toEqual([['g2', true]]);
});

it('counts a url that fails twice once', () => {
  answer({p1: signed(ONE, 'https://signed/one')});
  const {result} = renderHook(() => useOwnSessionPhotos('s1', PHOTOS, true));

  // The top and the viewer over it show the same url, so both can report it.
  act(() => {
    result.current.onLoadError('p1');
    result.current.onLoadError('p1');
  });
  act(() => result.current.onLoadError('p1'));

  expect(refresh).toHaveBeenCalledTimes(1);
  expect(onTop(result.current.photos)).toContainEqual(['p1', true]);
});

it('gives each photo a fresh fetch of its own', () => {
  answer({
    p1: signed(ONE, 'https://signed/one'),
    p2: signed(TWO, 'https://signed/two'),
  });
  const {result} = renderHook(() => useOwnSessionPhotos('s1', PHOTOS, true));

  act(() => result.current.onLoadError('p1'));
  act(() => result.current.onLoadError('p2'));

  expect(refresh).toHaveBeenCalledTimes(2);
});

describe('when the fresh fetch fails', () => {
  const lost = photo('lost/one.jpg', 1);
  const second = photo('lost/two.jpg', 2);
  const third = photo('lost/three.jpg', 3);
  const photos: SessionPhotos = {l1: lost, l2: second, l3: third};
  const urls: SignedSessionPhotos = {
    l1: signed(lost, 'https://signed/lost-1'),
    l2: signed(second, 'https://signed/lost-2'),
    l3: signed(third, 'https://signed/lost-3'),
  };

  it('takes only the photo that would not load off the top, and leaves the photo section its tiles', async () => {
    // The real request, since what it does when it fails is the point here.
    const {default: useActualUrls} = jest.requireActual<{
      default: typeof useSessionPhotoUrls;
    }>('@components/SessionPhotoGallery/useSessionPhotoUrls');
    mockedUseUrls.mockImplementation(useActualUrls);
    const mockedFetch = jest.mocked(fetchSessionPhotoUrls);
    mockedFetch.mockResolvedValueOnce(urls);
    let failRefetch: (error: Error) => void = () => {};
    mockedFetch.mockReturnValueOnce(
      new Promise((resolve, reject) => {
        failRefetch = reject;
      }),
    );
    const {result} = renderHook(() => useOwnSessionPhotos('s1', photos, true));
    await waitFor(() => expect(result.current.urls?.photos).toBe(urls));

    act(() => result.current.onLoadError('l2'));

    // Its place is kept while the fresh url may come.
    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(result.current.photos.map(({id}) => id)).toEqual(['l1', 'l2', 'l3']);

    await act(async () => failRefetch(new Error('500')));

    expect(
      result.current.photos.map(({id, signed: s}) => [id, s?.url]),
    ).toEqual([
      ['l1', 'https://signed/lost-1'],
      ['l3', 'https://signed/lost-3'],
    ]);
    expect(result.current.urls).toMatchObject({
      isLoading: false,
      hasError: false,
    });
    expect(result.current.urls?.photos).toBe(urls);
    expect(mockedFetch).toHaveBeenCalledTimes(2);
  });

  it('takes the photo back when a later fetch brings its url', () => {
    answer(urls);
    const {result, rerender} = renderHook(() =>
      useOwnSessionPhotos('s1', photos, true),
    );
    act(() => result.current.onLoadError('l2'));
    answer({}, false, true);
    rerender({});
    expect(result.current.photos.map(({id}) => id)).toEqual(['l1', 'l3']);

    answer({...urls, l2: signed(second, 'https://signed/lost-2-again')});
    rerender({});

    expect(result.current.photos.map(({signed: s}) => s?.url)).toEqual([
      'https://signed/lost-1',
      'https://signed/lost-2-again',
      'https://signed/lost-3',
    ]);
  });

  it('says so once the session has other photos than the ones it has urls for', () => {
    answer(urls);
    const {result, rerender} = renderHook(
      (current: SessionPhotos) => useOwnSessionPhotos('s1', current, true),
      {initialProps: photos},
    );
    const added = {...photos, l4: photo('lost/four.jpg', 4)};
    answer(urls, true);
    rerender(added);

    const failed = answer({}, false, true);
    rerender(added);

    expect(result.current.urls).toBe(failed);
  });
});

it('tries a photo that was left out once more when the connection is back', () => {
  const shaky = photo('shaky/one.jpg', 1);
  const photos: SessionPhotos = {k1: shaky};
  answer({k1: signed(shaky, 'https://signed/shaky-1')});
  const {result, rerender} = renderHook(() =>
    useOwnSessionPhotos('s1', photos, true),
  );
  act(() => result.current.onLoadError('k1'));
  answer({k1: signed(shaky, 'https://signed/shaky-2')});
  rerender({});
  act(() => result.current.onLoadError('k1'));
  expect(result.current.photos).toEqual([]);
  expect(refresh).toHaveBeenCalledTimes(1);

  act(() => mockNetwork.onReconnect?.());
  expect(refresh).toHaveBeenCalledTimes(2);
  answer({k1: signed(shaky, 'https://signed/shaky-3')});
  rerender({});
  expect(result.current.photos[0].signed?.url).toBe('https://signed/shaky-3');

  // It wasn't the connection: left out again, with no fetch of its own.
  act(() => result.current.onLoadError('k1'));

  expect(refresh).toHaveBeenCalledTimes(2);
  expect(result.current.photos).toEqual([]);
});
