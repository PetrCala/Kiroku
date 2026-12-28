import React from 'react';
import type {ReactElement} from 'react';
import PlusLimitGate from '@components/PlusLimitSheet/PlusLimitGate';
import usePlusLimitSheet from '@components/PlusLimitSheet/usePlusLimitSheet';
import useGroupList from '@hooks/useGroupList';
import Navigation from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';

type UseCrewLimitSheet = {
  /** Go to the screen that makes a group, or say that it takes Plus */
  startGroup: () => void;

  /** Render it once, anywhere on the screen */
  gate: ReactElement;
};

const openCreateGroup = () => Navigation.navigate(ROUTES.GROUP_CREATE);

/**
 * How many groups the user has started, which is what Kiroku Plus counts.
 *
 * @param newGroupID - one that's being made and doesn't count yet, though an
 *   answer that got lost may have left it in the list
 */
function useOwnGroupCount(newGroupID?: GroupID): number {
  const {groups} = useGroupList();
  return groups.filter(
    ({role, groupID}) =>
      role === CONST.GROUP.ROLE.OWNER && groupID !== newGroupID,
  ).length;
}

/**
 * What every way to a new group goes through. How many somebody can start
 * without Kiroku Plus is up to the plan; being in one never counts, and with the
 * plan off there's nothing in the way (docs/premium.md, 3.1).
 */
function useCrewLimitSheet(): UseCrewLimitSheet {
  const count = useOwnGroupCount();
  const {ask, sheet} = usePlusLimitSheet('OWN_CREWS');
  return {
    startGroup: () => ask(undefined, count, openCreateGroup),
    gate: <PlusLimitGate sheet={sheet} onGoOn={openCreateGroup} />,
  };
}

export default useCrewLimitSheet;
export {useOwnGroupCount};
