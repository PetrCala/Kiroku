import React,{useState} from 'react';
import {View} from 'react-native';
export const BadFormatB = ({items}:{items:string[]}) => {
  const [selected,setSelected]=useState<string|null>(null)
  return (<View>
      {items.map((item)=><View key={item} accessibilityLabel={item} onTouchEnd={()=>setSelected(item)} testID={selected===item?"selected-item":"unselected-item"} />)}
    </View>)
}
