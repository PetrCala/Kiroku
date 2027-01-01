import React, {useState} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNoticePress from '@hooks/useNoticePress';
import useThemeStyles from '@hooks/useThemeStyles';
import fitCaption from '@libs/SessionFeed/fitCaption';
import TextLines from './TextLines';
import type {TextLine} from './TextLines/types';

/** How much of a caption shows before "more". */
const MAX_LINES = 3;

type SessionFeedCaptionProps = {
  caption: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * What the owner wrote for their friends. Past three lines it ends in "… more",
 * and tapping that opens the rest in place (docs/session-feed.md, 8.3). Where
 * to cut depends on where the lines break, so the whole caption is laid out
 * unseen first; until that's known it's simply held to three lines.
 */
function SessionFeedCaption({caption, style}: SessionFeedCaptionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const noticePress = useNoticePress();
  const [isExpanded, setIsExpanded] = useState(false);
  const [width, setWidth] = useState<number>();
  const [lines, setLines] = useState<TextLine[]>();
  const [linkLines, setLinkLines] = useState<TextLine[]>();

  const link = translate('homeScreen.feed.more');
  const linkStyle = [
    styles.textNormal,
    styles.textStrong,
    styles.textIconColor,
  ];
  const linkWidth = linkLines?.at(0)?.width;
  const shortened =
    lines && width !== undefined && linkWidth !== undefined
      ? fitCaption(lines, MAX_LINES, width, linkWidth)
      : undefined;

  if (isExpanded) {
    return (
      <View style={style}>
        <Text style={styles.textNormal}>{caption}</Text>
      </View>
    );
  }

  return (
    <View style={style}>
      <View
        onLayout={({nativeEvent}) => setWidth(nativeEvent.layout.width)}
        testID="session-feed-caption">
        <Text style={styles.textNormal} numberOfLines={MAX_LINES}>
          {shortened ?? caption}
          {shortened === undefined ? null : (
            <>
              {'… '}
              <Text
                style={linkStyle}
                suppressHighlighting
                onPress={event => {
                  // It isn't one of our pressables, which do that themselves.
                  noticePress(event);
                  setIsExpanded(true);
                }}
                testID="session-feed-caption-more">
                {link}
              </Text>
            </>
          )}
        </Text>
        <TextLines style={styles.textNormal} onLines={setLines}>
          {caption}
        </TextLines>
        <TextLines style={linkStyle} onLines={setLinkLines}>
          {`… ${link}`}
        </TextLines>
      </View>
    </View>
  );
}

SessionFeedCaption.displayName = 'SessionFeedCaption';

export default SessionFeedCaption;
