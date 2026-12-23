import {Image} from 'expo-image';
import React from 'react';
import type {ImageSourcePropType} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import type ImageSVGProps from './types';

function ImageSVG({
  src,
  width = '100%',
  height = '100%',
  fill,
  contentFit = 'cover',
  style,
  onDisplay,
}: ImageSVGProps) {
  const StyleUtils = useStyleUtils();
  const tintColorProp = fill ? {tintColor: fill} : {};

  return (
    <Image
      contentFit={contentFit}
      source={src as ImageSourcePropType}
      style={[StyleUtils.getWidthAndHeightStyle(width, height), style]}
      onDisplay={onDisplay}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...tintColorProp}
    />
  );
}

ImageSVG.displayName = 'ImageSVG';
export default ImageSVG;
