// Web no-op: the `friends_open` trace is native only, like the boot trace
// (see StartupMetrics). The metrics measure a phone's tap-to-rows time.
import type FriendsOpenMetrics from './types';

const friendsOpenMetrics: FriendsOpenMetrics = {
  start: () => {},
  mark: () => {},
  setAttributes: () => {},
  end: () => {},
};

export type {
  FriendsOpenSource,
  FriendsOpenMark,
  FriendsOpenReleasedBy,
  FriendsOpenKind,
  FriendsOpenSavedList,
  FriendsOpenDetails,
} from './types';
export default friendsOpenMetrics;
