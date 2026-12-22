import {useEffect, useRef, useState} from 'react';
import {useFirebase} from '@context/global/FirebaseContext';
import * as Session from '@userActions/Session';

/**
 * Clears what the device holds for the user once their login ends: a sign-out
 * button, a revoked token or Apple credential, account deletion, another web
 * tab.
 *
 * Mounts at the app root, outside the error boundary, and goes by the auth state
 * alone. The signed-in screens also come down when a render crashes or a forced
 * update replaces the app, and drinks not yet sent have to survive that.
 *
 * Renders nothing.
 */
function SignOutCleanup() {
  const {auth} = useFirebase();
  const [isSignedIn, setIsSignedIn] = useState(false);
  const wasSignedInRef = useRef(false);

  useEffect(
    () => auth.onAuthStateChanged(user => setIsSignedIn(!!user)),
    [auth],
  );

  // From an effect, not from the listener, so that the signed-in screens are
  // gone first: React runs their unmount cleanups before this.
  useEffect(() => {
    if (isSignedIn) {
      wasSignedInRef.current = true;
      return;
    }
    // A launch with nobody signed in has nothing of theirs to clear.
    if (!wasSignedInRef.current) {
      return;
    }
    wasSignedInRef.current = false;
    Session.cleanupSession();
  }, [isSignedIn]);

  return null;
}

SignOutCleanup.displayName = 'SignOutCleanup';

export default SignOutCleanup;
