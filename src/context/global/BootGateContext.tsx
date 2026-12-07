import React, {useContext} from 'react';
import type {BootGateName} from '@libs/BootGate';

type BootGateActions = {
  /** Report a boot splash gate as resolved. Idempotent. */
  markReady: (gate: BootGateName) => void;
  /** Withdraw gates, e.g. the auth data inputs when AuthScreens unmounts. */
  markNotReady: (gates: readonly BootGateName[]) => void;
};

/**
 * Write side of the boot splash gate, for gates reported from below Kiroku
 * (today only AuthScreens' auth data inputs). Kiroku owns the gate through
 * `useBootGate` and provides this; the value is stable, so reporting a gate
 * never re-renders a consumer.
 */
const BootGateContext = React.createContext<BootGateActions>({
  markReady: () => {},
  markNotReady: () => {},
});

function useBootGateContext(): BootGateActions {
  return useContext(BootGateContext);
}

export default BootGateContext;
export {useBootGateContext};
export type {BootGateActions};
