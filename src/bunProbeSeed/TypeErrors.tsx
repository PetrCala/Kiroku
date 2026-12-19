// Seeded JSX type errors for the Bun parity probe. Probe branch only, never merged.
import React from 'react';
import {View} from 'react-native';

type ChildProps = {label: string; count: number};

function Child({label, count}: ChildProps) {
  return <View accessibilityLabel={`${label}${count}`} />;
}

export function SeedParent() {
  return (
    <View>
      <Child label="x" />
      <Child label={1} count={2} />
      <Child label="x" count={2} extra />
      <MissingComponent />
    </View>
  );
}
