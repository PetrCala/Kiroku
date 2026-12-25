import {useState} from 'react';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import Navigation from '@libs/Navigation/Navigation';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';
import useIsStillInFront from './useIsStillInFront';
import useLocalize from './useLocalize';

type StopComparing = {
  /** Stop, and go back to the group's page once that's done */
  stop: () => void;

  /**
   * It stays so while the screen closes. What's compared is gone by then, and
   * the offer to compare would show up on the way out.
   */
  isStopping: boolean;

  /** Why stopping didn't work, if it didn't */
  stopError: string | undefined;
};

/**
 * Stops comparing in a group, for the screens that show what's compared
 * (docs/groups.md, 6.3 and docs/group-statistics.md, 6).
 */
function useStopComparing(groupID: GroupID): StopComparing {
  const {translate} = useLocalize();
  const isStillInFront = useIsStillInFront();
  const [isStopping, setIsStopping] = useState(false);
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();

  const stop = () => {
    setErrorKind(undefined);
    setIsStopping(true);
    GroupActions.setGroupCompare(groupID, false)
      .then(() => {
        if (isStillInFront()) {
          Navigation.goBack(ROUTES.GROUP.getRoute(groupID));
          return;
        }
        setIsStopping(false);
      })
      .catch((error: unknown) => {
        setErrorKind(GroupActions.getGroupErrorKind(error));
        setIsStopping(false);
      });
  };

  return {
    stop,
    isStopping,
    stopError: errorKind
      ? translate(getGroupErrorTextPath(errorKind, 'groups.month.couldNotStop'))
      : undefined,
  };
}

export default useStopComparing;
