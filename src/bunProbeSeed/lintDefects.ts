// Seeded lint defects for the Bun parity probe. Probe branch only, never merged.
import _ from 'lodash';
import {ReactNode} from 'react';
import Clock from '../libs/Clock';

export const seedNode: ReactNode = null;

export const clockRef = Clock.getNow;

console.log('seeded no-console');

const maybe: string | undefined = Math.random() > 0.5 ? 'a' : undefined;
export const nonNull = maybe!.length;

export interface SeedShape {
  a: string;
}

export const seedArray: Array<string> = [];

export enum SeedEnum {
  A,
  B,
}

export const seedObject: object = {};

type Mode = 'a' | 'b' | 'c';
export function modeLabel(mode: Mode): string {
  switch (mode) {
    case 'a':
      return 'A';
    case 'b':
      return 'B';
  }
  return '';
}

const plain: string = String(Math.random());
export const redundant = plain as string;

export const parsedValue: string = JSON.parse('"a"');

export function pickOne(a?: string): string {
  return a || 'fallback';
}

export async function awaitsPlainValue(): Promise<number> {
  return await 1;
}

export function promiseInCondition(): boolean {
  if (Promise.resolve(true)) {
    return true;
  }
  return false;
}

export type seedLowerType = string;

export function noBraces(x: number): number {
  if (x) return 1;
  return 2;
}

// eslint-disable-next-line no-alert
export const unusedDirectiveTarget = 1;

export var legacyVar = 1;

export const _dangling = 1;

export const arrowBlock = () => {
  return 1;
};

export const concat = 'a' + String(Math.random());

export const unsafeFunctionType: Function = () => 1;

export type EmptyObj = {};

export type DupUnion = string | string;

export type IndexedStyle = {[key: string]: number};

export const lodashIsArray = _.isArray([]);

export const baseToString = String({});

/** @param {string} a Seeded type in a jsdoc tag. */
export function documented(a: string): string {
  return a;
}

export async function awaitInLoop(items: number[]): Promise<void> {
  for (const item of items) {
    await Promise.resolve(item);
  }
}
