import {createContext} from 'react';
import type {GestureType} from 'react-native-gesture-handler';

/** The swipe that goes back from the content it's around, if there is one. */
const SwipeBackGestureContext = createContext<GestureType | null>(null);

export default SwipeBackGestureContext;
