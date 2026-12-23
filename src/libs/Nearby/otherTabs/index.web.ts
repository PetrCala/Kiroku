import type {OtherTabs, SentPing} from './types';

/**
 * Two tabs are one device to the server, and each keeps its own timer. So that
 * they don't send twice as often, or flip between two squares on an edge, a tab
 * that sends one tells the rest. A broadcast channel passes it from memory to
 * memory, between tabs of this site only, and stores nothing.
 */
const CHANNEL_NAME = 'kiroku-nearby';

function openChannel(): BroadcastChannel | undefined {
  return typeof BroadcastChannel === 'undefined'
    ? undefined
    : new BroadcastChannel(CHANNEL_NAME);
}

const otherTabs: OtherTabs = {
  tellOtherTabs: ping => {
    const channel = openChannel();
    channel?.postMessage(ping);
    channel?.close();
  },
  onPingInOtherTab: callback => {
    const channel = openChannel();
    if (!channel) {
      return () => {};
    }
    channel.onmessage = (event: MessageEvent<SentPing>) => callback(event.data);
    return () => channel.close();
  },
};

export default otherTabs;
