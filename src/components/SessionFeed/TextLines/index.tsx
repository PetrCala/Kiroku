import React, {useRef} from 'react';
import type {ComponentRef} from 'react';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {TextLine, TextLinesProps} from './types';

/**
 * Where a laid out text breaks. The browser has no event for it, so this walks
 * the characters and starts a line wherever one sits lower than the last.
 */
function readLines(element: HTMLElement): TextLine[] {
  const node = element.firstChild;
  const text = node?.textContent ?? '';
  if (!node || text === '') {
    return [];
  }

  const range = document.createRange();
  const starts = [0];
  let lineTop: number | undefined;
  for (let index = 0; index < text.length; index++) {
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    const {top, height} = range.getBoundingClientRect();
    // A space the line broke at has no box.
    if (height > 0) {
      if (lineTop !== undefined && top >= lineTop + height / 2) {
        starts.push(index);
        lineTop = top;
      }
      lineTop ??= top;
    }
  }

  return starts.map((start, line) => {
    const end = starts[line + 1] ?? text.length;
    range.setStart(node, start);
    range.setEnd(node, end);
    return {
      text: text.slice(start, end),
      width: range.getBoundingClientRect().width,
    };
  });
}

/**
 * Lays a text out unseen, over the whole width of what it's in, and says where
 * its lines break.
 */
function TextLines({children, style, onLines}: TextLinesProps) {
  const styles = useThemeStyles();
  const ref = useRef<ComponentRef<typeof Text>>(null);

  return (
    <Text
      aria-hidden
      ref={ref}
      style={[style, styles.measuredText]}
      onLayout={() => {
        // On web a Text is its DOM element.
        const element = ref.current as unknown as HTMLElement | null;
        if (element) {
          onLines(readLines(element));
        }
      }}>
      {children}
    </Text>
  );
}

TextLines.displayName = 'TextLines';

export default TextLines;
