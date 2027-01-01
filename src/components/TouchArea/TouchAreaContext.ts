import {createContext} from 'react';

/**
 * Tells every `TouchArea` around of a press that came without a touch. Only
 * `useNoticePress` calls it.
 */
const TouchAreaContext = createContext<() => void>(() => {});

export default TouchAreaContext;
