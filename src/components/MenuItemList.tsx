import React from 'react';
import useSingleExecution from '@hooks/useSingleExecution';
import type {MenuItemProps} from './MenuItem';
import MenuItem from './MenuItem';

type MenuItemListProps = {
  /** An array of props that are pass to individual MenuItem components */
  menuItems: MenuItemProps[];

  /** Whether or not to use the single execution hook */
  shouldUseSingleExecution?: boolean;
};

function MenuItemList({
  menuItems = [],
  shouldUseSingleExecution = false,
}: MenuItemListProps) {
  const {isExecuting, singleExecution} = useSingleExecution();

  return (
    <>
      {menuItems.map(menuItemProps => (
        <MenuItem
          key={menuItemProps.title}
          // eslint-disable-next-line react/jsx-props-no-spreading
          {...menuItemProps}
          disabled={!!menuItemProps.disabled || isExecuting}
          onPress={
            shouldUseSingleExecution
              ? singleExecution(menuItemProps.onPress)
              : menuItemProps.onPress
          }
        />
      ))}
    </>
  );
}

MenuItemList.displayName = 'MenuItemList';

export default MenuItemList;
