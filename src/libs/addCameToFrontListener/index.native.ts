import AppStateMonitor from '@libs/AppStateMonitor';
import type AddCameToFrontListener from './types';

const addCameToFrontListener: AddCameToFrontListener = callback =>
  AppStateMonitor.addBecameActiveListener(callback);

export default addCameToFrontListener;
