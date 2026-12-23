import NAVIGATORS from '@src/NAVIGATORS';
import type {State} from './types';

/**
 * The name of the flow right under the topmost one in the right modal, such as
 * the notification list under the session summary it opened. Undefined when the
 * modal holds one flow, or isn't open: whatever is underneath then is outside
 * the modal, and shows once the modal is dismissed.
 */
function getModalFlowBeneath(rootState: State | undefined): string | undefined {
  const modal = rootState?.routes[rootState.routes.length - 1];
  if (modal?.name !== NAVIGATORS.RIGHT_MODAL_NAVIGATOR) {
    return undefined;
  }
  const flows = modal.state?.routes;
  return flows?.[flows.length - 2]?.name;
}

export default getModalFlowBeneath;
