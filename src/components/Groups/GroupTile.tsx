import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import {getGroupEmoji, getGroupInitial} from '@libs/GroupUtils';

/** Where a tile goes: a group's page, the Friends tab's strip, a row, a chip. */
type GroupTileSize = 72 | 60 | 52 | 28;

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
  const styles = useThemeStyles();
  const emoji = getGroupEmoji(icon);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="group-tile"
      style={[styles.groupTile, styles.groupTileSize(size)]}>
      <Text
        // The tile doesn't grow with the system's text size, so neither does
        // what's on it.
        allowFontScaling={false}
        style={[styles.groupTileText(size), !emoji && styles.textStrong]}>
        {emoji ?? getGroupInitial(name)}
      </Text>
    </View>
  );
}

GroupTile.displayName = 'GroupTile';

export default GroupTile;
export type {GroupTileSize};
