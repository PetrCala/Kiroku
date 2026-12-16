import React, {useEffect} from 'react';
import {AccessibilityInfo} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import useFloatingBarPlace from './useFloatingBarPlace';
import DeletedSessionBar from '.';

/**
 * The undo offer of a deleted session, over whichever screen the user is on.
 *
 * Mounted once, above the navigator: a session is often deleted from a page
 * that closes with it, and the offer has to outlive that page. Where it would
 * be in the way it's hidden, and the time to undo runs on.
 */
function FloatingDeletedSessionBar() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const place = useFloatingBarPlace();
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);

  // iOS has no live regions, so there it has to be said out loud.
  useEffect(() => {
    if (
      getPlatform() !== CONST.PLATFORM.IOS ||
      !held ||
      !SessionDelete.isHeldByThisRun(held)
    ) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      translate('sessionMenu.deleted', {sessionName: held.sessionName}),
    );
  }, [held, translate]);

  if (!place) {
    return null;
  }
  return (
    <DeletedSessionBar style={[styles.deletedSessionBarFloating, place]} />
  );
}

FloatingDeletedSessionBar.displayName = 'FloatingDeletedSessionBar';

export default FloatingDeletedSessionBar;
