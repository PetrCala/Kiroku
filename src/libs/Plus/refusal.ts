import HttpsError from '@libs/Errors/HttpsError';
import CONST from '@src/CONST';
import {isLimitFeature} from './access';
import {PLUS_FEATURES} from './plan';
import type {PlusFeature, PlusLimitFeature} from './plan';

/** What the server refused because Plus is what makes room for more. */
type PlusLimitRefusal = {
  feature: PlusLimitFeature;

  /** The limit they reached, as the server counts it */
  limit?: number;
};

const REFUSAL_REASON = 'plus_limit';

/**
 * Whether a request failed at a limit of Kiroku Plus: a 409 with the reason
 * `plus_limit`, the same for crews, photos and shared sessions. `undefined` for
 * any other error, and for a feature this version doesn't know, which is then a
 * conflict like any other.
 */
function getPlusLimitRefusal(error: unknown): PlusLimitRefusal | undefined {
  if (
    !(error instanceof HttpsError) ||
    Number(error.status) !== CONST.HTTP_STATUS.CONFLICT ||
    error.data?.reason !== REFUSAL_REASON
  ) {
    return undefined;
  }
  const {feature: name, limit} = error.data;
  const feature = (Object.keys(PLUS_FEATURES) as PlusFeature[]).find(
    known => known === name,
  );
  if (!feature || !isLimitFeature(feature)) {
    return undefined;
  }
  return typeof limit === 'number' ? {feature, limit} : {feature};
}

export default getPlusLimitRefusal;
export type {PlusLimitRefusal};
