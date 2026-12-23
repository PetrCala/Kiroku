/**
 * Every product event there is, and everything one can say.
 *
 * This is a drinking tracker. No amount, drink type, place, name, typed text or
 * id of a person or a session may get in, so a property is one of a few fixed
 * words, the name of a flag, the id of an experiment, or a whole number in a
 * range. Nothing else fits the types, and `toEventProps` checks it again at
 * runtime, because an event also comes back out of storage.
 *
 * The same list, in the same order, is in docs/experiments.md §3.1 and in
 * kiroku-api, which drops whatever doesn't match its own. A new event goes into
 * all three, with the question it answers.
 */
import type {TupleToUnion} from 'type-fest';
import {isExperimentID} from '@libs/Experiments';
import CONST from '@src/CONST';

/** Stands for the id of an experiment. Anybody can read those in the config. */
const EXPERIMENT_ID = 'experiment_id';

const MODES = ['live', 'past'] as const;

const EVENTS = {
  /** Who reached the place that differs? */
  experiment_exposed: {
    flag: CONST.EXPERIMENT_READY_FLAGS,
    experiment: EXPERIMENT_ID,
    group: ['control', 'treatment'],
  },
  /** Who opens Kiroku without logging anything? On which version? */
  app_opened: {start: ['cold', 'resume']},
  /** Are the parts we build looked at? */
  tab_viewed: {tab: ['home', 'friends', 'statistics', 'settings']},
  /** How often does somebody set out to log? */
  logging_opened: {mode: MODES},
  /** Is the first drink still quick to add? */
  logging_first_drink: {mode: MODES, seconds: {min: 0, max: 3600}},
  /** How often is it given up? */
  logging_finished: {
    mode: MODES,
    outcome: ['saved', 'discarded'],
    seconds: {min: 0, max: 86400},
  },
} as const;

type EventName = keyof typeof EVENTS;

type Range = {min: number; max: number};

/** What a property may be: one of these words, a number in here, or an experiment's id. */
type Rule = readonly string[] | Range | typeof EXPERIMENT_ID;

type RuleValue<TRule> = TRule extends readonly string[]
  ? TupleToUnion<TRule>
  : TRule extends Range
    ? number
    : string;

type EventProps<TName extends EventName> = {
  -readonly [TProp in keyof (typeof EVENTS)[TName]]: RuleValue<
    (typeof EVENTS)[TName][TProp]
  >;
};

type LoggingMode = TupleToUnion<typeof MODES>;

type LoggingOutcome = EventProps<'logging_finished'>['outcome'];

type Tab = EventProps<'tab_viewed'>['tab'];

function isEventName(value: unknown): value is EventName {
  return Object.keys(EVENTS).some(name => name === value);
}

function doesFit(rule: Rule, value: unknown): value is string | number {
  if (rule === EXPERIMENT_ID) {
    return isExperimentID(value);
  }
  if ('min' in rule) {
    return (
      Number.isInteger(value) &&
      Number(value) >= rule.min &&
      Number(value) <= rule.max
    );
  }
  return typeof value === 'string' && rule.includes(value);
}

/**
 * The properties of an event as they may be sent: the ones its rules name and
 * no others. `undefined` when the name isn't on the list or a property is
 * missing or doesn't fit, since the server would drop such an event anyway.
 */
function toEventProps(
  name: unknown,
  props: unknown,
): Record<string, string | number> | undefined {
  if (!isEventName(name) || typeof props !== 'object' || props === null) {
    return undefined;
  }
  const values = props as Record<string, unknown>;
  const safeProps: Record<string, string | number> = {};
  for (const [prop, rule] of Object.entries<Rule>(EVENTS[name])) {
    const value = values[prop];
    if (!doesFit(rule, value)) {
      return undefined;
    }
    safeProps[prop] = value;
  }
  return safeProps;
}

/** Whole seconds between two times, pulled into the range the event allows. */
function toSeconds(from: number, to: number, {min, max}: Range): number {
  return Math.min(max, Math.max(min, Math.round((to - from) / 1000)));
}

export {EVENTS, isEventName, toEventProps, toSeconds};
export type {EventName, EventProps, LoggingMode, LoggingOutcome, Tab};
