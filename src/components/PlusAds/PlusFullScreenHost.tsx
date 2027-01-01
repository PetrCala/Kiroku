import React, {useState} from 'react';
import ScreensBelow from '@components/FullScreenPage/ScreensBelow';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import PlusFullScreenAd from './PlusFullScreenAd';

type PlusFullScreenHostProps = {
  /** Every screen of the app */
  children: React.ReactNode;
};

/**
 * Puts our own page over the screens of the app (`PlusFullScreenAd`), and keeps
 * a screen reader away from them for as long as it's up. The screens themselves
 * don't render for that. With the plan off there's no page to wait for.
 */
function PlusFullScreenHost({children}: PlusFullScreenHostProps) {
  const isPlanOn = useIsPlusPlanOn();
  const [isCovered, setIsCovered] = useState(false);
  return (
    <>
      <ScreensBelow isCovered={isCovered} testID="plus-full-screen-below">
        {children}
      </ScreensBelow>
      {!!isPlanOn && <PlusFullScreenAd onCover={setIsCovered} />}
    </>
  );
}

PlusFullScreenHost.displayName = 'PlusFullScreenHost';

export default PlusFullScreenHost;
