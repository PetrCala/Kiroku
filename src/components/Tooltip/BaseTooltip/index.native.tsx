import type ChildrenProps from '@src/types/utils/ChildrenProps';

// We can't use the common component for the Tooltip as Web implementation uses DOM specific method
function Tooltip({children}: ChildrenProps) {
  return children;
}

Tooltip.displayName = 'Tooltip';

export default Tooltip;
