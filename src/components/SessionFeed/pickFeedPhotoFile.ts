import type {SessionPhotoCard} from '@src/types/onyx';

/**
 * How far a card-size file may be stretched on a card: the screen pixels one of
 * its pixels may cover across. Past this the photo's own file is loaded.
 *
 * It belongs with the width card files are made at, 960 px (P1 of
 * docs/session-photo-card-size.md): the two were judged together, on one
 * comparison page. At 960 a card file sits at 1.28 on the largest iPhone
 * (a card 408 wide at 3x, 1224 pixels), and at about 1.9 when it's a landscape
 * photo cropped into a portrait frame. Change one and the other needs
 * another look.
 */
const MAX_CARD_FILE_STRETCH = 1.5;

type Size = {
  width: number;
  height: number;
};

/**
 * A card-size file as it reaches a card. A server that makes card files but
 * doesn't sign them yet sends one without a url, and that one can't be loaded.
 */
type FeedPhotoCard = SessionPhotoCard & {url?: string};

type FeedPhotoFileParams = {
  /** The storage path of the photo's own file */
  path: string;

  /** A signed url of the photo's own file */
  url: string;

  /** The photo's card-size file, when the server sent one */
  card?: FeedPhotoCard;

  /** The frame the photo fills on the card, in layout points */
  frame: Size;

  /** Screen pixels to a layout point */
  pixelRatio: number;

  /** A card file's url that has already failed to load */
  failedCardUrl?: string;
};

/** The file a card loads for one photo. */
type FeedPhotoFile = {
  /** Where to load it from */
  url: string;

  /**
   * What the image cache keeps it under: the storage path of the file that's
   * loaded. A photo's two files never share an entry, so a card file can't turn
   * up where the photo's own file was asked for.
   */
  cacheKey: string;

  /** Whether it's the card-size file, not the photo's own */
  isCard: boolean;
};

/**
 * The screen pixels one pixel of a card file covers across, once the file
 * fills the frame.
 *
 * The file needs as many pixels across as the frame has screen pixels, times
 * how far the frame's crop scales it up: a file of a wider shape than the frame
 * fills the frame's height, and what's left over at its sides is cut off.
 */
function getCardFileStretch(
  card: Pick<SessionPhotoCard, 'w' | 'h'>,
  frame: Size,
  pixelRatio: number,
): number {
  const cropScale = Math.max(1, card.w / card.h / (frame.width / frame.height));
  const pixelsNeeded = frame.width * pixelRatio * cropScale;
  return pixelsNeeded / card.w;
}

/** Whether there is a card file that can be loaded and judged at all. */
function isLoadable(
  card: FeedPhotoCard | undefined,
  path: string,
): card is SessionPhotoCard & {url: string} {
  return (
    !!card?.url && !!card.path && card.path !== path && card.w > 0 && card.h > 0
  );
}

/**
 * Which of a photo's two files a card loads (docs/session-photo-card-size.md,
 * 4.6): the card-size file where it covers the frame well enough, the photo's
 * own where it doesn't.
 *
 * The oldest photo sets the frame for all of a card's photos, so a landscape
 * photo behind a portrait one is cropped to fill it and shows only part of its
 * width. A card file would be stretched too far there, and on a wide card in a
 * browser, and the photo's own file is loaded as before.
 *
 * Without a card file, without a url for it, or after it failed to load, it's
 * the photo's own file, exactly as before there were card files.
 */
function pickFeedPhotoFile({
  path,
  url,
  card,
  frame,
  pixelRatio,
  failedCardUrl,
}: FeedPhotoFileParams): FeedPhotoFile {
  const original = {url, cacheKey: path, isCard: false};
  if (!isLoadable(card, path) || card.url === failedCardUrl) {
    return original;
  }
  // A frame that hasn't been laid out says nothing about what would do.
  if (!(frame.width > 0 && frame.height > 0 && pixelRatio > 0)) {
    return original;
  }
  if (getCardFileStretch(card, frame, pixelRatio) > MAX_CARD_FILE_STRETCH) {
    return original;
  }
  return {url: card.url, cacheKey: card.path, isCard: true};
}

export default pickFeedPhotoFile;
export {getCardFileStretch};
export type {FeedPhotoCard, FeedPhotoFile, FeedPhotoFileParams};
