/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The user's own photos for the top of their session page. What this pins
 * down: off, the page asks for nothing and has no photo on top; on, it asks
 * once and shows the photos that are on the session, oldest first, a photo
 * without a url included; until the answer is in, a url one of Home's cards
 * got for the same photo is used; and a photo that won't load brings one fresh
 * fetch for each url that fails.
 */
import {act, renderHook} from '@testing-library/react-native';
import {keepFetchedUrls} from '@components/SessionFeed/useFeedPhotos';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoUrls} from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import useOwnSessionPhotos from '@screens/DrinkingSession/useOwnSessionPhotos';
import type {SessionPhotos, SignedSessionPhotos} from '@src/types/onyx';

jest.mock('@components/SessionPhotoGallery/useSessionPhotoUrls', () => ({
  __esModule: true,
  default: jest.fn(),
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

function answer(photos: SignedSessionPhotos, isLoading = false) {
  const urls: SessionPhotoUrls = {photos, isLoading, hasError: false, refresh};
  mockedUseUrls.mockReturnValue(urls);
  return urls;
}

beforeEach(() => {
  jest.clearAllMocks();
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

it('fetches again once for each url that fails', () => {
  answer({p1: signed(ONE, 'https://signed/one')});
  const {result, rerender} = renderHook(() =>
    useOwnSessionPhotos('s1', PHOTOS, true),
  );

  act(() => result.current.onLoadError('p1'));
  act(() => result.current.onLoadError('p1'));
  // A photo that has no fetched url yet: its answer is still on its way.
  act(() => result.current.onLoadError('p2'));

  expect(refresh).toHaveBeenCalledTimes(1);

  // The fresh url, once it fails as well, gets a fetch of its own.
  answer({p1: signed(ONE, 'https://signed/one-again')});
  rerender({});
  act(() => result.current.onLoadError('p1'));

  expect(refresh).toHaveBeenCalledTimes(2);
});
