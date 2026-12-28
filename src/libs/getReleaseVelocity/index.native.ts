import type GetReleaseVelocity from './types';

/** iOS and Android measure the speed at the release themselves. */
const getReleaseVelocity: GetReleaseVelocity = velocity => {
  'worklet';

  return velocity;
};

export default getReleaseVelocity;
