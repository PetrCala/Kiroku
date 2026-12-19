// Seeded react-native-a11y defects. Probe branch only, never merged.
import React from 'react';
import {TouchableOpacity, View} from 'react-native';
import {PressableWithFeedback} from '../Pressable';

export function A11yDefects() {
  return (
    <View>
      <View accessibilityRole="not-a-role" />
      <View accessibilityState={{notAState: true}} />
      <View accessibilityActions={[{name: 'activate'}, {name: 7}]} />
      <View accessibilityValue={{min: 'low'}} />
      <View accessibilityComponentType="nope" />
      <View accessibilityTraits="nope" />
      <View accessibilityStates={['not-a-state']} />
      <PressableWithFeedback onPress={() => undefined} />
      <TouchableOpacity>
        <TouchableOpacity />
      </TouchableOpacity>
    </View>
  );
}
