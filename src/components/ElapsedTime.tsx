import type {StyleProp, TextStyle} from 'react-native';
import useCurrentTime from '@hooks/useCurrentTime';
import useThemeStyles from '@hooks/useThemeStyles';
import formatElapsedTime from '@libs/formatElapsedTime';
import Text from './Text';

type ElapsedTimeProps = {
  /** When the timer started counting, in milliseconds since the epoch. */
  startTime: number;

  /** Additional text styles. */
  style?: StyleProp<TextStyle>;

  /** Test ID for the rendered text. */
  testID?: string;
};

/**
 * A running `h:mm:ss` timer since `startTime`. It subscribes to the shared
 * clock itself, so each tick re-renders only this text, never its parent.
 */
function ElapsedTime({startTime, style, testID}: ElapsedTimeProps) {
  const styles = useThemeStyles();
  const now = useCurrentTime();

  return (
    <Text style={[styles.elapsedTime, style]} testID={testID}>
      {formatElapsedTime(now - startTime)}
    </Text>
  );
}

ElapsedTime.displayName = 'ElapsedTime';

export default ElapsedTime;
export type {ElapsedTimeProps};
