/** How a round is logged on the shared session screen. */
type RoundControl = 'button' | 'scope';

/** How a drink is logged for someone who hasn't joined yet. */
type AbsentDrinks = 'step' | 'give';

/**
 * Which of the round controls being compared this device shows (Sessions v2
 * W6b, contract 2.6). Set from the test tools, in dev and ad-hoc builds only,
 * and gone once a variant is picked.
 */
type RoundVariants = {
  /** A Round button beside Add, or a "just me / whole table" switch above it */
  roundControl?: RoundControl;

  /** A "not here yet" step on the round, or "Give to the table" on a drink */
  absentDrinks?: AbsentDrinks;
};

export default RoundVariants;
export type {AbsentDrinks, RoundControl};
