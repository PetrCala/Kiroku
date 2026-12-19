// Seeded type errors for the Bun parity probe. Probe branch only, never merged.
import {nope} from 'react'; // TS2305
import missingModule from './doesNotExist'; // TS2307

export const numberFromString: number = 'not a number'; // TS2322

function takesNumber(n: number): number {
  return n;
}

takesNumber('x'); // TS2345
takesNumber(); // TS2554

const seedObject = {userName: 1};
export const missingProp = seedObject.missing; // TS2339
export const typoProp = seedObject.usrName; // TS2551

export const unknownName = notDeclaredAnywhere + 1; // TS2304

export function implicitAny(p) {
  // TS7006
  return p;
}

export function maybeLength(s?: string): number {
  return s.length; // TS18048
}

type Needs = {a: number; b: string};
export const incomplete: Needs = {a: 1}; // TS2741

export const unrelatedCompare = (1 as number) === ('a' as string); // TS2367

export const badDate = new Date({}); // TS2769

export class Uninitialized {
  value: number; // TS2564
}

const fixedRecord = {a: 1};
const dynamicKey: string = 'a';
export const dynamicValue = fixedRecord[dynamicKey]; // TS7053

export function wrongReturn(): string {
  return 1; // TS2322
}

export const extraProp: {a: number} = {a: 1, z: 2}; // TS2353

type Dup = 1;
type Dup = 2; // TS2300, reported on both declarations

export function noReturn(): number {} // TS2355

const notCallable = 5;
notCallable(); // TS2349

const nullable = document.getElementById('x');
export const nullableId = nullable.id; // TS18047

export {nope, missingModule};
