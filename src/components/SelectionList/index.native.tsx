import React from 'react';
import {Keyboard} from 'react-native';
import BaseSelectionList from './BaseSelectionList';
import type {BaseSelectionListProps, ListItem} from './types';

function SelectionList<TItem extends ListItem>(
  props: BaseSelectionListProps<TItem>,
) {
  return (
    <BaseSelectionList
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      onScrollBeginDrag={() => Keyboard.dismiss()}
    />
  );
}

SelectionList.displayName = 'SelectionList';

export default SelectionList;
