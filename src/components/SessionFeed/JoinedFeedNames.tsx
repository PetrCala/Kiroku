import React, {useState} from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getPeopleLines, {describePeople} from './getPeopleLines';
import TextLines from './TextLines';

type JoinedFeedNamesProps = {
  /** Everybody on the card, in its order. Empty for a name that isn't known */
  names: string[];
};

/**
 * Who is on a joint card, on one line. When the names don't fit, fewer of them
 * are said and the rest counted, because a line that's simply cut off would
 * drop somebody without a word. What fits depends on the font, so each way of
 * saying it is laid out unseen first. A single name that is still too long gives
 * way, and the count beside it doesn't.
 */
function JoinedFeedNames({names}: JoinedFeedNamesProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  // By what was laid out, so a card reused for other people measures anew.
  const [fits, setFits] = useState<Record<string, boolean>>({});
  const textStyle = [styles.textNormal, styles.textStrong];

  const lines = getPeopleLines(names);
  const fitting = lines.find(
    line => fits[describePeople(line, translate)] !== false,
  );
  const shown = fitting ?? lines.at(-1);
  if (!shown) {
    return null;
  }

  return (
    <View>
      {shown.othersCount > 0 ? (
        <View
          style={[styles.flexRow, styles.gap1]}
          testID="session-feed-joint-names">
          <Text style={[textStyle, styles.flexShrink1]} numberOfLines={1}>
            {shown.names.join(', ')}
          </Text>
          <Text style={[textStyle, styles.flexShrink0]} numberOfLines={1}>
            {translate('homeScreen.feed.joined.others', {
              count: shown.othersCount,
            })}
          </Text>
        </View>
      ) : (
        <Text
          style={textStyle}
          numberOfLines={1}
          testID="session-feed-joint-names">
          {describePeople(shown, translate)}
        </Text>
      )}
      {/* The last one is what's left when nothing fits. */}
      {lines.slice(0, -1).map(line => {
        const text = describePeople(line, translate);
        return (
          <TextLines
            key={text}
            style={textStyle}
            onLines={laidOut => {
              const isFitting = laidOut.length < 2;
              setFits(previous =>
                previous[text] === isFitting
                  ? previous
                  : {...previous, [text]: isFitting},
              );
            }}>
            {text}
          </TextLines>
        );
      })}
    </View>
  );
}

JoinedFeedNames.displayName = 'JoinedFeedNames';

export default JoinedFeedNames;
