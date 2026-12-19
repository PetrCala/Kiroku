// Seeded React lint defects for the Bun parity probe. Probe branch only, never merged.
import React, {useEffect, useRef, useState} from 'react';
import {Text, TouchableOpacity, View} from 'react-native';
import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';

type SeedProps = {count: number; items: string[]};

const SeedContext = React.createContext({value: 0});

export function LeakedRender({count}: SeedProps) {
  return <View>{count && <View />}</View>;
}

export function ConditionalHook({count}: SeedProps) {
  if (count > 0) {
    useState(0);
  }
  return null;
}

export function MissingDeps({count}: SeedProps) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    setTotal(count + total);
  }, []);
  return <Text>{total}</Text>;
}

export function RefInRender() {
  const ref = useRef(0);
  return <Text>{ref.current}</Text>;
}

export function MutatesProps({items}: SeedProps) {
  items.push('x');
  return <View />;
}

export function ConstructedContext() {
  return <SeedContext.Provider value={{value: 1}} />;
}

export function InitializerCall() {
  const [seed] = useState(Math.random());
  return <Text>{seed}</Text>;
}

export function Pressy() {
  return <TouchableOpacity />;
}

function WithDefaults({label}: {label?: string}) {
  return <Text>{label}</Text>;
}
WithDefaults.defaultProps = {label: 'x'};
export {WithDefaults};

Onyx.connect({key: ONYXKEYS.NETWORK, callback: () => undefined});
