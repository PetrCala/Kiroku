import type {StyleProp, TextStyle} from 'react-native';

/** One line of a text as it was laid out. */
type TextLine = {
  /** What's on it, with any space or line break it ends in */
  text: string;

  /** How wide it came out */
  width: number;
};

type TextLinesProps = {
  /** The text to lay out */
  children: string;

  style?: StyleProp<TextStyle>;

  /** Called with the lines, and again when they change */
  onLines: (lines: TextLine[]) => void;
};

export type {TextLine, TextLinesProps};
