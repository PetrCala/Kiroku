import React, {useCallback, useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
// eslint-disable-next-line no-restricted-imports -- only the type of a ref to the app's own Text
import type {Text as RNText} from 'react-native';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import FocusTrapForModal from '@components/FocusTrap/FocusTrapForModal';
import BUTTONS_REST_MS from '@components/FullScreenPage/BUTTONS_REST_MS';
import useClosePage from '@components/FullScreenPage/useClosePage';
import usePageSlide from '@components/FullScreenPage/usePageSlide';
import useReaderStart from '@components/FullScreenPage/useReaderStart';
import useInert from '@hooks/useInert';
import useThemeStyles from '@hooks/useThemeStyles';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import type {ShownNotes} from '@libs/WhatsNew/opening';
import * as PreferencesActions from '@userActions/Preferences';
import WhatsNewScreen from './WhatsNewScreen';

type WhatsNewPageProps = {
  shown: ShownNotes;
};

/**
 * The screen of a big release as a page over the app (docs/whats-new.md, 3): it
 * slides up, and every touch goes to what's below until it's all the way up.
 * That's when the account has seen it. Continue, Android's back button and
 * Escape close it, Continue a moment later than the other two.
 */
function WhatsNewPage({shown}: WhatsNewPageProps) {
  const styles = useThemeStyles();
  const {notes, stage} = shown;
  const {version} = notes;
  const isUp = stage === 'up';

  const finishComing = useCallback(() => {
    if (!WhatsNewOpening.arrive()) {
      return;
    }
    // What they're looking at, which can be older than the app: its own notes
    // may still wait for a flag.
    PreferencesActions.markWhatsNewSeen(version);
  }, [version]);
  const slideY = usePageSlide({
    isLeaving: stage === 'leaving',
    onUp: finishComing,
    onGone: WhatsNewOpening.remove,
  });
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{translateY: slideY.get()}],
  }));

  const [isButtonOn, setIsButtonOn] = useState(false);
  useEffect(() => {
    if (!isUp) {
      return;
    }
    const timer = setTimeout(() => setIsButtonOn(true), BUTTONS_REST_MS);
    return () => clearTimeout(timer);
  }, [isUp]);
  const pressContinue = () => {
    // A key gets to the button without a tap.
    if (!isButtonOn) {
      return;
    }
    WhatsNewOpening.close();
  };
  useClosePage(isUp, WhatsNewOpening.close);

  // "New in 1.0.8" stands over the headline, and the headline is what's read
  // first.
  const headlineRef = useRef<RNText>(null);
  useReaderStart(headlineRef, isUp);
  const pageRef = useRef<View>(null);
  useInert(pageRef, !isUp);

  return (
    <FocusTrapForModal
      active={isUp}
      initialFocus={() =>
        (headlineRef.current as unknown as HTMLElement | null) ?? undefined
      }>
      <View
        ref={pageRef}
        role="dialog"
        aria-modal
        accessibilityViewIsModal={isUp}
        accessibilityElementsHidden={!isUp}
        importantForAccessibility={isUp ? 'auto' : 'no-hide-descendants'}
        aria-hidden={!isUp}
        // Until it's up and once it leaves, every touch goes to what's below.
        style={[styles.pageOverApp, !isUp && styles.pointerEventsNone]}
        testID="whats-new-page">
        <Animated.View style={[styles.flex1, slideStyle]}>
          <WhatsNewScreen
            notes={notes}
            onClose={pressContinue}
            headlineRef={headlineRef}
            isButtonResting={!isButtonOn}
          />
        </Animated.View>
      </View>
    </FocusTrapForModal>
  );
}

WhatsNewPage.displayName = 'WhatsNewPage';

export default WhatsNewPage;
