// Seeded defects in a JS file, where airbnb-typescript's TS-only override
// must not apply. Probe branch only, never merged.
import missing from 'bun-probe-package-that-does-not-exist';
import _ from 'lodash';
import Clock from '../libs/Clock';

export const value = missing;
export const undefinedGlobal = someUndefinedGlobalForProbe;

export const shadowed = 1;
export function shadows() {
  const shadowed = 2;
  return shadowed;
}

export function defaultFirst(a = 1, b) {
  return a + b;
}

export const dotted = {alpha: 1}['alpha'];

export function getNow() {
  return Clock.getNow();
}

export class Useless {
  constructor() {}
}

export const mapped = _.map([1, 2], n => n * 2);
