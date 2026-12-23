import type {ImageSource} from 'expo-image';
import type {
  ImageRequireSource,
  ImageResizeMode,
  ImageStyle,
  ImageURISource,
  StyleProp,
} from 'react-native';

type ExpoImageSource = ImageSource | number | ImageSource[];

type ImageOnLoadEvent = {
  nativeEvent: {
    width: number;
    height: number;
  };
};

type BaseImageProps = {
  /** The static asset or URI source of the image */
  source:
    | ExpoImageSource
    | Omit<ImageURISource, 'cache'>
    | ImageRequireSource
    | undefined;

  /** Event for when the image is fully loaded and returns the natural dimensions of the image */
  onLoad?: (event: ImageOnLoadEvent) => void;
};

type ImageOwnProps = BaseImageProps & {
  /** Styles for the Image */
  style?: StyleProp<ImageStyle>;

  /** How should the image fit within its container */
  resizeMode?: ImageResizeMode;

  /** Event for when the image begins loading */
  onLoadStart?: () => void;

  /** Event for when the image finishes loading */
  onLoadEnd?: () => void;

  /** Error handler */
  onError?: () => void;

  /** Progress events while the image is downloading */
  onProgress?: () => void;
};

export type {BaseImageProps, ImageOwnProps, ExpoImageSource, ImageOnLoadEvent};
