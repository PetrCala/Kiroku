import React from 'react';
import BaseImage from './BaseImage';
import type {ImageOwnProps} from './types';

function Image({source, ...forwardedProps}: ImageOwnProps) {
  return (
    <BaseImage
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...forwardedProps}
      source={
        // A bundled asset may arrive wrapped as {uri: <asset number>}
        typeof source === 'object' &&
        'uri' in source &&
        typeof source.uri === 'number'
          ? source.uri
          : source
      }
    />
  );
}

function imagePropsAreEqual(
  prevProps: ImageOwnProps,
  nextProps: ImageOwnProps,
) {
  return prevProps.source === nextProps.source;
}

const MemoizedImage = React.memo(Image, imagePropsAreEqual);

MemoizedImage.displayName = 'Image';

export default MemoizedImage;
