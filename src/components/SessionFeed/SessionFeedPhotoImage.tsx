import {Image} from 'expo-image';
import React, {useState} from 'react';
import {PixelRatio} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';
import pickFeedPhotoFile from './pickFeedPhotoFile';
import type {FeedPhotoFile} from './pickFeedPhotoFile';
import type {FeedPhoto} from './useFeedPhotos';

/** A photo fades in over its placeholder. */
const FADE_IN = {
  duration: 200,
  effect: 'cross-dissolve',
  timing: 'ease-out',
} as const;

/**
 * The files that were on screen since the app started. expo-image fades a photo
 * in every time it's mounted, even from memory, and a card that scrolls back in
 * mounts its photos again. These are just there.
 */
const shownFiles = new Set<string>();

type SessionFeedPhotoImageProps = {
  /** The storage path of the photo's own file */
  path: string;

  /** Where the photo can be loaded from */
  signed: NonNullable<FeedPhoto['signed']>;

  /** The frame the photo fills, which the card's oldest photo set */
  frame: {width: number; height: number};

  /** Called once the photo's card-size file is on screen */
  onCardFileLoad: (file: FeedPhotoFile) => void;

  /** Called when the photo's own file can't be loaded */
  onLoadError: () => void;
};

/**
 * One photo of a card, from whichever of its two files suits the frame
 * (`pickFeedPhotoFile`). A card-size file that won't load gives way to the
 * photo's own file, which then loads exactly as it did before there were card
 * files.
 */
function SessionFeedPhotoImage({
  path,
  signed,
  frame,
  onCardFileLoad,
  onLoadError,
}: SessionFeedPhotoImageProps) {
  const styles = useThemeStyles();
  // The card file's url that couldn't be loaded. The photo's own file takes
  // over, once: a url fetched later is another one and gets its own try.
  const [failedCardUrl, setFailedCardUrl] = useState<string>();
  const file = pickFeedPhotoFile({
    path,
    url: signed.url,
    card: signed.card,
    frame,
    pixelRatio: PixelRatio.get(),
    failedCardUrl,
  });
  // As it was at first: the file is about to be one of them.
  const [wasShown] = useState(() => shownFiles.has(file.cacheKey));

  return (
    <Image
      // The path outlives the url, so an image that was loaded once
      // still shows after its url expired, with no connection too.
      source={{uri: file.url, cacheKey: file.cacheKey}}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={wasShown ? null : FADE_IN}
      // Every photo has an image of its own (the card keys them), so this only
      // makes sure that none dissolves from another card's.
      recyclingKey={path}
      style={styles.flex1}
      onLoad={() => {
        shownFiles.add(file.cacheKey);
        if (file.isCard) {
          onCardFileLoad(file);
        }
      }}
      onError={() => {
        if (file.isCard) {
          setFailedCardUrl(file.url);
          return;
        }
        onLoadError();
      }}
    />
  );
}

SessionFeedPhotoImage.displayName = 'SessionFeedPhotoImage';

export default SessionFeedPhotoImage;
