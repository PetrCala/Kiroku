/* eslint-disable @typescript-eslint/naming-convention -- a mock's __esModule is dictated by Node's module shape */
import React from 'react';
import type {ComponentType} from 'react';
import type {PlusLimitSheetProps} from '@components/PlusLimitSheet';
import type {Plus} from '@hooks/usePlus';
import {canUse, limitOf} from '@libs/Plus/access';
import resolvePlan from '@libs/Plus/resolvePlan';

/**
 * Kiroku Plus for the tests of what hangs on it: `usePlus` with the real plan
 * and the real rules, and the limit's sheet as two things to press.
 */

type PlusOptions = {
  isPlanOn?: boolean;
  hasPlus?: boolean;
  /** The server's record. It follows `hasPlus`, except right after paying */
  hasServerPlus?: boolean;
  isKnown?: boolean;
  /** Settings on top of the plan, as the server would send them */
  override?: unknown;
};

/** What `usePlus` answers. By default: the plan is on and they don't have it. */
function buildPlus({
  isPlanOn = true,
  hasPlus = false,
  hasServerPlus = hasPlus,
  isKnown = true,
  override,
}: PlusOptions = {}): Plus {
  const plan = resolvePlan(override, false);
  const context = {isPlanOn, plan, hasPlus, hasServerPlus};
  return {
    isPlanOn,
    hasPlus,
    plan,
    state: {
      isKnown,
      hasPlus,
      hasServerPlus,
      status: hasPlus ? 'active' : 'none',
      neverEnds: false,
      willRenew: hasPlus,
    },
    canUse: feature => canUse(feature, context),
    limitOf: feature => limitOf(feature, context),
  };
}

/** The limit's sheet, as its feature and limit and its two buttons. */
function LimitSheetStandIn({
  feature,
  limit,
  isVisible,
  onClose,
  onSeePlus,
}: PlusLimitSheetProps) {
  const {Text} = jest.requireActual<{
    Text: ComponentType<Record<string, unknown>>;
  }>('react-native');
  if (!isVisible) {
    return null;
  }
  return (
    <>
      <Text testID="limit-sheet">{`${feature} ${limit}`}</Text>
      <Text testID="limit-see-plus" onPress={onSeePlus} />
      <Text testID="limit-not-now" onPress={onClose} />
    </>
  );
}

/** For `jest.mock('@components/PlusLimitSheet', ...)`. */
const limitSheetMock = {__esModule: true, default: LimitSheetStandIn};

type PlusFixtures = {limitSheetMock: typeof limitSheetMock};

export {buildPlus, limitSheetMock};
export type {PlusFixtures, PlusOptions};
