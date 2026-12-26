import {useEffect, useState} from 'react';
import useIsAppVisible from '@hooks/useIsAppVisible';
import {subscribeToLocationAnswers} from '@libs/Permissions/browserLocationGrant';
import getLocationAccess from '@libs/Permissions/getLocationAccess';
import type {LocationAccess} from '@libs/Permissions/getLocationAccess/types';

/**
 * What the system lets the app know about the position, read again whenever the
 * app comes back to the front (the user may have changed it in the settings),
 * whenever the browser answers a request for the position, whoever made it, and
 * on demand through `refresh`. Never prompts. Undefined until the first answer.
 */
function useLocationAccess() {
  const [access, setAccess] = useState<LocationAccess>();
  const isVisible = useIsAppVisible();

  useEffect(() => {
    if (!isVisible) {
      return;
    }
    getLocationAccess().then(setAccess);
  }, [isVisible]);

  useEffect(
    () =>
      subscribeToLocationAnswers(() => {
        getLocationAccess().then(setAccess);
      }),
    [],
  );

  const refresh = () =>
    getLocationAccess().then(value => {
      setAccess(value);
      return value;
    });

  return {access, refresh};
}

export default useLocationAccess;
