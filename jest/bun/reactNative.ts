/**
 * Second preload of `bun test`: makes the React Native family in
 * `node_modules` load and render, the way the `jest-expo` preset does for Jest.
 */
import {install} from './rn/plugin';
import setUp from './rn/setup';

// The plugin has to be in place before the first React Native file loads.
install();
setUp();
