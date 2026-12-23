import React from 'react';
import {View} from 'react-native';
import TextWithTooltip from '@components/TextWithTooltip';
import useThemeStyles from '@hooks/useThemeStyles';
import BaseListItem from './BaseListItem';
import type {ListItem, RadioListItemProps} from './types';

function RadioListItem<TItem extends ListItem>({
  item,
  isFocused,
  showTooltip,
  isDisabled,
  onSelectRow,
  onFocus,
  shouldSyncFocus,
}: RadioListItemProps<TItem>) {
  const styles = useThemeStyles();

  return (
    <BaseListItem
      item={item}
      wrapperStyle={[
        styles.flex1,
        styles.justifyContentBetween,
        styles.sidebarLinkInner,
        styles.userSelectNone,
        styles.optionRow,
        isFocused && styles.sidebarLinkActive,
      ]}
      isFocused={isFocused}
      isDisabled={isDisabled}
      onSelectRow={onSelectRow}
      onFocus={onFocus}
      shouldSyncFocus={shouldSyncFocus}>
      <View style={[styles.flex1, styles.alignItemsStart]}>
        <TextWithTooltip
          shouldShowTooltip={showTooltip}
          text={item.text ?? ''}
          style={[
            styles.optionDisplayName,
            isFocused ? styles.sidebarLinkActiveText : styles.sidebarLinkText,
            styles.sidebarLinkTextBold,
            styles.pre,
            isDisabled && styles.colorMuted,
          ]}
        />
      </View>
    </BaseListItem>
  );
}

RadioListItem.displayName = 'RadioListItem';

export default RadioListItem;
