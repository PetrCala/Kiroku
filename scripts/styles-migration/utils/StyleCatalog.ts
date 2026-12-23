/**
 * Finds styles that are the same. A style is compared by what it's worth in every case (`StyleValues.loadStyleCases`), property by property,
 * so `styles.mb2` equals `{marginBottom: 8}`, while a font size that grows with the phone's text setting never equals a plain number.
 */
import {toText} from './StyleValues';
import type {StyleCase, StyleObject} from './StyleValues';

/** A style as its properties, each with its text in every case. A property that is missing in a case has a mark of its own there. */
type StyleShape = Map<string, string>;

type NamedStyle = {
  name: string;
  /** The helper module, or undefined for a key of `index.ts`. */
  module?: string;
  shape: StyleShape;
  values: StyleObject[];
};

type Equivalents = {
  /** Keys of `index.ts` with the same value. */
  named: string[];
  /** Helper classes that add up to it: one, or the smallest number up to three. */
  helpers: string[][];
  /** The same with keys of `index.ts` among them. Only filled when nothing else is the same. */
  mixed: string[][];
};

const SEPARATOR = '\u0001';
const MISSING = '<missing>';

/** How many combinations are worth listing for one style. */
const MAX_COMBINATIONS = 4;

function isStyleObject(value: unknown): value is StyleObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Undefined when a value isn't a plain style in every case. */
function getShape(values: unknown[]): StyleShape | undefined {
  if (!values.every(isStyleObject)) {
    return undefined;
  }
  const names = [...new Set(values.flatMap(value => Object.keys(value)))];
  return new Map(
    names
      .sort()
      .map(name => [
        name,
        values
          .map(value => (name in value ? toText(value[name]) : MISSING))
          .join(SEPARATOR),
      ]),
  );
}

function getShapeText(shape: StyleShape): string {
  return JSON.stringify([...shape]);
}

/** One readable text for a value that may depend on the case: the value itself, or the different ones. */
function describeProperty(texts: string | undefined): string {
  return [...new Set((texts ?? MISSING).split(SEPARATOR))].join(' | ');
}

function isPartOf(part: StyleShape, whole: StyleShape): boolean {
  return (
    part.size > 0 &&
    [...part].every(([name, texts]) => whole.get(name) === texts)
  );
}

/** The smallest sets of up to three styles that together have exactly the properties of `shape`. */
function findCombinations(
  shape: StyleShape,
  candidates: NamedStyle[],
): string[][] {
  const parts = candidates.filter(candidate =>
    isPartOf(candidate.shape, shape),
  );
  const found: string[][] = [];
  const search = (
    start: number,
    chosen: NamedStyle[],
    covered: Set<string>,
    size: number,
  ) => {
    if (found.length >= MAX_COMBINATIONS) {
      return;
    }
    if (chosen.length === size) {
      if (covered.size === shape.size) {
        found.push(chosen.map(({name}) => name));
      }
      return;
    }
    for (let i = start; i < parts.length; i++) {
      const names = [...parts[i].shape.keys()];
      if (names.some(name => !covered.has(name))) {
        search(
          i + 1,
          [...chosen, parts[i]],
          new Set([...covered, ...names]),
          size,
        );
      }
    }
  };
  for (let size = 1; size <= 3 && found.length === 0; size++) {
    search(0, [], new Set(), size);
  }
  return found;
}

class StyleCatalog {
  /** The static keys of `index.ts`. */
  public readonly keys: NamedStyle[] = [];

  public readonly helpers: NamedStyle[] = [];

  private readonly keysByShape = new Map<string, string[]>();

  constructor(
    cases: StyleCase[],
    ownKeys: string[],
    helperKeys: Array<{name: string; module: string}>,
  ) {
    ownKeys.forEach(name => {
      const style = StyleCatalog.read(cases, name);
      if (style) {
        this.keys.push(style);
        const text = getShapeText(style.shape);
        this.keysByShape.set(text, [
          ...(this.keysByShape.get(text) ?? []),
          name,
        ]);
      }
    });
    helperKeys.forEach(({name, module}) => {
      const style = StyleCatalog.read(cases, name);
      if (style) {
        this.helpers.push({...style, module});
      }
    });
  }

  private static read(
    cases: StyleCase[],
    name: string,
  ): NamedStyle | undefined {
    const values = cases.map(({styles}) => styles[name]);
    const shape = getShape(values);
    return shape && {name, shape, values: values as StyleObject[]};
  }

  public findEquivalents(values: unknown[], except?: string): Equivalents {
    const shape = getShape(values);
    if (!shape || shape.size === 0) {
      return {named: [], helpers: [], mixed: []};
    }
    const named = (this.keysByShape.get(getShapeText(shape)) ?? []).filter(
      name => name !== except,
    );
    const helpers = findCombinations(shape, this.helpers);
    const mixed =
      named.length === 0 && helpers.length === 0
        ? findCombinations(shape, [
            ...this.helpers,
            ...this.keys.filter(({name}) => name !== except),
          ])
        : [];
    return {named, helpers, mixed};
  }

  /** Keys of `index.ts` with the same value in every case. */
  public getDuplicates(): string[][] {
    return [...this.keysByShape].flatMap(([text, names]) =>
      names.length > 1 && text !== '[]' ? [names] : [],
    );
  }

  /** Helper classes with the same value under different names. */
  public getHelperDuplicates(): string[][] {
    const groups = new Map<string, string[]>();
    this.helpers.forEach(({name, module, shape}) => {
      if (shape.size > 0) {
        const text = getShapeText(shape);
        groups.set(text, [...(groups.get(text) ?? []), `${module}.${name}`]);
      }
    });
    return [...groups.values()].filter(names => names.length > 1);
  }

  /** Pairs of keys that are the same but for one property. They share at least two others, or every margin would be close to every other. */
  public getNearDuplicates(): Array<{
    keys: [string, string];
    property: string;
    values: [string, string];
    shared: number;
  }> {
    const result: ReturnType<StyleCatalog['getNearDuplicates']> = [];
    this.keys.forEach((first, index) => {
      this.keys.slice(index + 1).forEach(second => {
        if (Math.abs(first.shape.size - second.shape.size) > 1) {
          return;
        }
        const names = new Set([...first.shape.keys(), ...second.shape.keys()]);
        const different = [...names].filter(
          name => first.shape.get(name) !== second.shape.get(name),
        );
        const shared = names.size - different.length;
        if (different.length === 1 && shared >= 2) {
          const [property] = different;
          result.push({
            keys: [first.name, second.name],
            property,
            values: [
              describeProperty(first.shape.get(property)),
              describeProperty(second.shape.get(property)),
            ],
            shared,
          });
        }
      });
    });
    return result;
  }
}

export default StyleCatalog;
export {getShape, getShapeText};
export type {Equivalents, NamedStyle, StyleShape};
