import React, {useEffect, useRef, useSyncExternalStore} from 'react';
import type {View} from 'react-native';
import ScreensBelow from '@components/FullScreenPage/ScreensBelow';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useInert from '@hooks/useInert';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import WhatsNewOpener from './WhatsNewOpener';
import WhatsNewPage from './WhatsNewPage';

type WhatsNewHostProps = {
  /** Every screen of the app */
  children: React.ReactNode;
};

/**
 * Puts the screen of a big release over the screens of the app
 * (docs/whats-new.md, 3 and 8.1), when it opens by itself and from the test
 * tools, and keeps a screen reader away from them for as long as it's up. They
 * don't render for any of that.
 */
function WhatsNewHost({children}: WhatsNewHostProps) {
  const isEnabled = useFeatureFlag('WHATS_NEW');
  const shown = useSyncExternalStore(
    WhatsNewOpening.subscribe,
    WhatsNewOpening.getShown,
  );
  const isUp = shown?.stage === 'up';
  const belowRef = useRef<View>(null);
  useInert(belowRef, isUp);

  // They signed out. It isn't for whoever comes next.
  useEffect(() => WhatsNewOpening.remove, []);

  return (
    <>
      <ScreensBelow ref={belowRef} isCovered={isUp} testID="whats-new-below">
        {children}
      </ScreensBelow>
      {isEnabled ? <WhatsNewOpener /> : null}
      {shown ? <WhatsNewPage key={shown.openingNo} shown={shown} /> : null}
    </>
  );
}

WhatsNewHost.displayName = 'WhatsNewHost';

export default WhatsNewHost;
