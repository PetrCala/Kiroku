import useFeatureFlag from './useFeatureFlag';
import useGroupsEnabled from './useGroupsEnabled';

/**
 * Whether the people of a group can compare statistics, for components: the
 * `GROUP_STATISTICS` flag together with groups (docs/group-statistics.md, 8).
 * `NEW_STATISTICS` has no say in it.
 *
 * Everything about comparing asks this hook. Should it ever become a paid
 * feature, this is the one place for that check.
 */
function useGroupStatisticsEnabled(): boolean {
  const isGroupsOn = useGroupsEnabled();
  const isStatisticsOn = useFeatureFlag('GROUP_STATISTICS');
  return isGroupsOn && isStatisticsOn;
}

export default useGroupStatisticsEnabled;
