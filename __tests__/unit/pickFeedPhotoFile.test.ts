/**
 * Which of a photo's two files a feed card loads
 * (docs/session-photo-card-size.md, 4.6). The cases are the contract's own:
 * the screens of its table, the landscape photo behind a portrait one, and
 * every way a card file can be missing.
 */
import pickFeedPhotoFile, {
  getCardFileStretch,
} from '@components/SessionFeed/pickFeedPhotoFile';
import type {FeedPhotoFileParams} from '@components/SessionFeed/pickFeedPhotoFile';

/** The shapes a card's frame may take, as width over height. */
const TALLEST = 4 / 5;
const WIDEST = 4 / 3;

const PATH = 'session_images/ann/s1/p1.jpg';
const URL = 'https://photos.example.test/p1.jpg?sig=1';
const CARD_PATH = 'session_images/ann/s1/card/p1.webp';
const CARD_URL = 'https://photos.example.test/card/p1.webp?sig=1';

const ORIGINAL = {url: URL, cacheKey: PATH, isCard: false};
const CARD_FILE = {url: CARD_URL, cacheKey: CARD_PATH, isCard: true};

/** A card file as the server makes it: 960 wide at most, never upscaled. */
const cardOf = (w: number, h: number) => {
  const width = Math.min(960, w);
  return {
    path: CARD_PATH,
    w: width,
    h: Math.round((width * h) / w),
    url: CARD_URL,
  };
};

/** The frame of a card this wide, in the shape its oldest photo gives it. */
const frameOf = (width: number, shape: number) => ({
  width,
  height: width / shape,
});

const PORTRAIT = cardOf(1080, 1440);
const LANDSCAPE = cardOf(1080, 810);

const pick = (params: Partial<FeedPhotoFileParams>) =>
  pickFeedPhotoFile({
    path: PATH,
    url: URL,
    card: PORTRAIT,
    frame: frameOf(361, TALLEST),
    pixelRatio: 3,
    ...params,
  });

describe('pickFeedPhotoFile', () => {
  describe('a portrait photo in its own frame', () => {
    it.each([
      ['375 pt at 2x', 343, 2, 0.715],
      ['390 pt at 3x', 358, 3, 1.119],
      ['393 pt at 3x', 361, 3, 1.128],
      ['Android, 360 dp at 3x', 328, 3, 1.025],
      ['the largest iPhone, 440 pt at 3x', 408, 3, 1.275],
    ])('loads the card file on %s', (_, width, pixelRatio, stretch) => {
      const frame = frameOf(width, TALLEST);

      expect(getCardFileStretch(PORTRAIT, frame, pixelRatio)).toBeCloseTo(
        stretch,
        2,
      );
      expect(pick({frame, pixelRatio})).toEqual(CARD_FILE);
    });
  });

  describe('a landscape photo behind a portrait one', () => {
    // The oldest photo is 3:4, so the frame is as tall as a card gets, and a
    // 1080 x 810 photo shows only 648 of its pixels across it.
    it('loads its own file on a 3x phone, where the card file would be stretched to 1.9', () => {
      const frame = frameOf(361, TALLEST);

      expect(getCardFileStretch(LANDSCAPE, frame, 3)).toBeCloseTo(1.88, 2);
      expect(pick({card: LANDSCAPE, frame})).toEqual(ORIGINAL);
    });

    it('loads its own file on the largest iPhone too', () => {
      const frame = frameOf(408, TALLEST);

      expect(getCardFileStretch(LANDSCAPE, frame, 3)).toBeCloseTo(2.125, 2);
      expect(pick({card: LANDSCAPE, frame})).toEqual(ORIGINAL);
    });

    it('still loads the card file on a 2x phone, which needs fewer pixels', () => {
      const frame = frameOf(343, TALLEST);

      expect(getCardFileStretch(LANDSCAPE, frame, 2)).toBeCloseTo(1.19, 2);
      expect(pick({card: LANDSCAPE, frame, pixelRatio: 2})).toEqual(CARD_FILE);
    });

    it('loads the card file when the landscape photo sets the frame itself', () => {
      const frame = frameOf(408, WIDEST);

      expect(getCardFileStretch(LANDSCAPE, frame, 3)).toBeCloseTo(1.275, 2);
      expect(pick({card: LANDSCAPE, frame})).toEqual(CARD_FILE);
    });
  });

  describe('a portrait photo behind a landscape one', () => {
    it('is cut at the top and bottom, which costs no pixels across', () => {
      const frame = frameOf(408, WIDEST);

      expect(getCardFileStretch(PORTRAIT, frame, 3)).toBeCloseTo(1.275, 2);
      expect(pick({frame})).toEqual(CARD_FILE);
    });
  });

  describe('a photo without a card file to load', () => {
    it('loads its own file when there is no card', () => {
      expect(pick({card: undefined})).toEqual(ORIGINAL);
    });

    it('loads its own file when the card came without a url', () => {
      const {path, w, h} = PORTRAIT;

      expect(pick({card: {path, w, h}})).toEqual(ORIGINAL);
      expect(pick({card: {path, w, h, url: ''}})).toEqual(ORIGINAL);
    });

    it('loads its own file when the card has no size or no path', () => {
      expect(pick({card: {...PORTRAIT, w: 0}})).toEqual(ORIGINAL);
      expect(pick({card: {...PORTRAIT, h: 0}})).toEqual(ORIGINAL);
      expect(pick({card: {...PORTRAIT, w: Number.NaN}})).toEqual(ORIGINAL);
      expect(pick({card: {...PORTRAIT, path: ''}})).toEqual(ORIGINAL);
    });

    it("never files a card under the photo's own path", () => {
      expect(pick({card: {...PORTRAIT, path: PATH}})).toEqual(ORIGINAL);
    });

    it('loads its own file after the card file failed, until there is a fresh url for it', () => {
      expect(pick({failedCardUrl: CARD_URL})).toEqual(ORIGINAL);

      const fresh = 'https://photos.example.test/card/p1.webp?sig=2';
      expect(
        pick({card: {...PORTRAIT, url: fresh}, failedCardUrl: CARD_URL}),
      ).toEqual({...CARD_FILE, url: fresh});
    });

    it('loads its own file while the frame has no size', () => {
      expect(pick({frame: {width: 0, height: 0}})).toEqual(ORIGINAL);
      expect(pick({frame: {width: 361, height: 0}})).toEqual(ORIGINAL);
      expect(pick({pixelRatio: 0})).toEqual(ORIGINAL);
    });
  });

  describe('a photo narrower than 960', () => {
    // Its card file has the same pixels, only encoded again, and is judged by
    // them like any other.
    const narrow = cardOf(720, 960);

    it('has a card file as wide as itself', () => {
      expect(narrow).toEqual(expect.objectContaining({w: 720, h: 960}));
    });

    it('loads the card file where 720 pixels are enough', () => {
      const frame = frameOf(343, TALLEST);

      expect(getCardFileStretch(narrow, frame, 2)).toBeCloseTo(0.95, 2);
      expect(pick({card: narrow, frame, pixelRatio: 2})).toEqual(CARD_FILE);
    });

    it("loads the photo's own file where they aren't", () => {
      const frame = frameOf(408, TALLEST);

      expect(getCardFileStretch(narrow, frame, 3)).toBeCloseTo(1.7, 2);
      expect(pick({card: narrow, frame})).toEqual(ORIGINAL);
    });
  });

  describe('a wide card in a browser', () => {
    it.each([
      ['600 wide at 2x', 600, 2, 1.25, CARD_FILE],
      ['1000 wide at 1x', 1000, 1, 1.04, CARD_FILE],
      ['720 wide at 2x, right at the limit', 720, 2, 1.5, CARD_FILE],
      ['721 wide at 2x, just past it', 721, 2, 1.502, ORIGINAL],
      ['800 wide at 2x', 800, 2, 1.67, ORIGINAL],
      ['1000 wide at 2x', 1000, 2, 2.08, ORIGINAL],
    ])('%s', (_, width, pixelRatio, stretch, file) => {
      const frame = frameOf(width, TALLEST);

      expect(getCardFileStretch(PORTRAIT, frame, pixelRatio)).toBeCloseTo(
        stretch,
        2,
      );
      expect(pick({frame, pixelRatio})).toEqual(file);
    });
  });
});
