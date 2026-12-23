import useFeatureFlag from './useFeatureFlag';

/**
 * Whether groups are on, for components: the `GROUPS` flag. Re-renders when a
 * remote override changes. Outside React, use `isGroupsEnabled`
 * (`@libs/GroupUtils`).
 *
 * With it off nothing about groups renders, no group route is called, and a
 * `groupList` or `groups_*` key that arrives anyway is ignored.
 */
function useGroupsEnabled(): boolean {
  return useFeatureFlag('GROUPS');
}

export default useGroupsEnabled;
