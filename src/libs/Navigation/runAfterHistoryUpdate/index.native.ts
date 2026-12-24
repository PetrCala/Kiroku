import type RunAfterHistoryUpdate from './types';

/** There's no browser history here, so the two navigations stay one step. */
const runAfterHistoryUpdate: RunAfterHistoryUpdate = callback => callback();

export default runAfterHistoryUpdate;
