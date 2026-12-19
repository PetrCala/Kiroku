// Seeded defects for the rules that used to come through FlatCompat
// (airbnb-typescript, import-alias, you-dont-need-lodash-underscore).
// Probe branch only, never merged.
import {doesNotExist} from 'bun-probe-package-that-does-not-exist';
import _ from 'lodash';
import Clock from '../libs/Clock.ts';
import DateUtils from '../libs/DateUtils';

export const unresolved = doesNotExist;
export const clockWithExtension = Clock;
export const dateUtils = DateUtils;

export const shadowed = 1;
export function shadows(): number {
  const shadowed = 2;
  return shadowed;
}

export function usesBeforeDefine(): number {
  const value = later + 1;
  const later = 1;
  return value;
}

const plainObject = {alpha: 1};
export const dotted = plainObject['alpha'];

export function defaultFirst(a = 1, b: number): number {
  return a + b;
}

export function loopFunc(): Array<() => number> {
  const fns: Array<() => number> = [];
  let i = 0;
  while (i < 3) {
    fns.push(() => i);
    i += 1;
  }
  return fns;
}

export async function returnsAwait(): Promise<number> {
  return await Promise.resolve(1);
}

export class Useless {
  constructor() {}
}

export function unusedExpression(flag: boolean): void {
  flag && Clock.getNow();
}

export function impliedEval(): void {
  setTimeout('Clock.getNow()', 10);
}

export async function noAwait(): Promise<number> {
  return 1;
}

export const arrayConstructor = new Array(1, 2);

export const imprecise = 9007199254740993;

export const undefinedGlobal = someUndefinedGlobalForProbe;

export const mapped = _.map([1, 2], n => n * 2);
export const objectKeys = _.keys({a: 1});
export const isNaNCheck = _.isNaN(1);
export const throttled = _.throttle(() => undefined, 10);
export const cloned = _.cloneDeep({a: 1});
