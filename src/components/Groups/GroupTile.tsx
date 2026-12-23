import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getGroupEmoji, getGroupInitial} from '@libs/GroupUtils';

/** Where a tile goes: a group's page, the Friends tab's strip, a row, a chip. */
type GroupTileSize = 72 | 60 | 52 | 28;

/** Groups are square and people are round, so the two can't be mixed up. */
const RADIUS_RATIO = 0.3;
const EMOJI_RATIO = 0.5;
/** Emoji are drawn taller than their font size, and Android clips them. */
const LINE_HEIGHT_RATIO = 1.25;

type GroupTileProps = {
  /** The key of the group's picture. One this app doesn't know shows a letter */
  icon: string | undefined;

  /** The group's name, for that letter */
  name: string | undefined;

  /** The width and height of the tile */
  size: GroupTileSize;
};

/**
 * A group's picture: an emoji on a rounded square (docs/groups.md, 9.1). Screen
 * readers skip it, because the group's name is always next to it.
 */
function GroupTile({icon, name, size}: GroupTileProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  const emoji = getGroupEmoji(icon);
  const fontSize = size * EMOJI_RATIO;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="group-tile"
      style={[
        styles.alignItemsCenter,
        styles.justifyContentCenter,
        {
          width: size,
          height: size,
          borderRadius: size * RADIUS_RATIO,
          backgroundColor: theme.cardSoftBG,
        },
      ]}>
      <Text
        // The tile doesn't grow with the system's text size, so neither does
        // what's on it.
        allowFontScaling={false}
        fontSize={fontSize}
        style={[
          {lineHeight: fontSize * LINE_HEIGHT_RATIO},
          !emoji && styles.textStrong,
        ]}>
        {emoji ?? getGroupInitial(name)}
      </Text>
    </View>
  );
}

GroupTile.displayName = 'GroupTile';

export default GroupTile;
export type {GroupTileSize};
