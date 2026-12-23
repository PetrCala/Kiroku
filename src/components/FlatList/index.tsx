import type {ForwardedRef} from 'react';
import React, {forwardRef} from 'react';
import type {FlatListProps} from 'react-native';
import {FlatList} from 'react-native';

/**
 * On web a FlatList reacts to a scroll every 50 ms unless told otherwise. This
 * one reacts to every scroll event, so rows and the next page come in sooner.
 */
function WebFlatList<TItem>(
  props: FlatListProps<TItem>,
  ref: ForwardedRef<FlatList>,
) {
  return (
    <FlatList
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
      scrollEventThrottle={1}
      ref={ref}
    />
  );
}

WebFlatList.displayName = 'WebFlatList';

export default forwardRef(WebFlatList);
