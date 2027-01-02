import React, {useCallback, useState} from 'react';
import type {ReactNode} from 'react';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';
import SessionMenu from '.';

/** The session a list's menu is about. */
type SessionMenuTarget = {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;
};

type UseSessionMenu = {
  /** Open the menu for a session. Keeps its identity between renders. */
  openMenu: (target: SessionMenuTarget) => void;

  /** The menu itself, for the list to render next to its rows */
  menu: ReactNode;
};

/** The one menu a list of sessions has for all of its rows. */
function useSessionMenu(): UseSessionMenu {
  const [target, setTarget] = useState<SessionMenuTarget>();
  const [isVisible, setIsVisible] = useState(false);
  const openMenu = useCallback((newTarget: SessionMenuTarget) => {
    setTarget(newTarget);
    setIsVisible(true);
  }, []);

  return {
    openMenu,
    menu: target ? (
      <SessionMenu
        sessionId={target.sessionId}
        session={target.session}
        isVisible={isVisible}
        onClose={() => setIsVisible(false)}
      />
    ) : null,
  };
}

export default useSessionMenu;
