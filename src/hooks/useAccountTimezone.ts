import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import useCurrentUserData from './useCurrentUserData';

/**
 * The timezone for sessions that have none of their own. The same answer as
 * `DateUtils.getAccountTimezone()`, but it renders again when it changes.
 */
function useAccountTimezone(): SelectedTimezone {
  return useCurrentUserData()?.timezone?.selected ?? getDeviceTimezone();
}

export default useAccountTimezone;
