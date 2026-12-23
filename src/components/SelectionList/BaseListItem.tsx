import React, {useRef} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import PressableWithFeedback from '@components/Pressable/PressableWithFeedback';
import useSyncFocus from '@hooks/useSyncFocus';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {BaseListItemProps, ListItem} from './types';

function BaseListItem<TItem extends ListItem>({
  item,
  wrapperStyle,
  isDisabled = false,
  onSelectRow,
  children,
  isFocused,
  shouldSyncFocus = true,
  onFocus = () => {},
}: BaseListItemProps<TItem>) {
  const theme = useTheme();
  const styles = useThemeStyles();

  const pressableRef = useRef<View | null>(null);

  // Sync focus on an item
  useSyncFocus(pressableRef, !!isFocused, shouldSyncFocus);
  const handleMouseLeave = (e: React.MouseEvent<Element, MouseEvent>) => {
    e.stopPropagation();
  };

  return (
    // Rows are never pending. The wrapper stays for its iOS fix, see offlineFeedback.default
    <OfflineWithFeedback>
      <PressableWithFeedback
        ref={pressableRef}
        // A long press does nothing, but without a handler it would select the row
        onLongPress={() => {}}
        onPress={e => {
          // The list handles the Enter key itself
          if (
            e &&
            'key' in e &&
            e.key === CONST.KEYBOARD_SHORTCUTS.ENTER.shortcutKey
          ) {
            return;
          }
          onSelectRow(item);
        }}
        disabled={isDisabled && !item.isSelected}
        accessibilityLabel={item.text ?? ''}
        role={CONST.ROLE.BUTTON}
        hoverDimmingValue={1}
        hoverStyle={styles.hoveredComponentBG}
        dataSet={{[CONST.SELECTION_SCRAPER_HIDDEN_ELEMENT]: true}}
        onMouseDown={e => e.preventDefault()}
        id={item.keyForList ?? ''}
        onFocus={onFocus}
        onMouseLeave={handleMouseLeave}>
        <View style={wrapperStyle}>
          {children}

          {item.isSelected && (
            <View
              style={[styles.flexRow, styles.alignItemsCenter, styles.ml3]}
              accessible={false}>
              <View>
                <Icon src={KirokuIcons.Checkmark} fill={theme.success} />
              </View>
            </View>
          )}
        </View>
      </PressableWithFeedback>
    </OfflineWithFeedback>
  );
}

BaseListItem.displayName = 'BaseListItem';

export default BaseListItem;
