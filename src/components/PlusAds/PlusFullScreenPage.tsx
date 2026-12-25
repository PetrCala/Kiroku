import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {LayoutChangeEvent} from 'react-native';
import {AccessibilityInfo, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Button from '@components/Button';
import CustomStatusBarAndBackground from '@components/CustomStatusBarAndBackground';
import FocusTrapForModal from '@components/FocusTrap/FocusTrapForModal';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import PlusCoin from '@components/Plus/PlusCoin';
import ScrollView from '@components/ScrollView';
import {
  getCloseDuration,
  shouldDismiss,
} from '@components/SessionPhotoViewer/viewerGeometry';
import Text from '@components/Text';
import ThemeProvider from '@components/ThemeProvider';
import ThemeStylesProvider from '@components/ThemeStylesProvider';
import useLocalize from '@hooks/useLocalize';
import usePlus from '@hooks/usePlus';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import getPlatform from '@libs/getPlatform';
import type {PlusAdId} from '@libs/Plus/plan';
import CONST from '@src/CONST';
import getPlusAdTexts from './getPlusAdTexts';
import PlusAdPicture from './PlusAdPicture';

const CLOSE_ICON_SIZE = 18;
const CLOSE_DISC_OPACITY = 0.09;
const COIN_SIZE = 96;

/** The picture's own size, the turned card and the coin under it. */
const PICTURE_WIDTH = 393;
const PICTURE_HEIGHT = 304;

/** Smaller than this it wouldn't say anything any more, so it goes. */
const MIN_PICTURE_SCALE = 0.35;

/** Of the room the picture leaves free, this much is above it. */
const SHARE_ABOVE_PICTURE = 1 / 3;

/** Under the last button: this much, or the home bar and a little more. */
const MIN_BOTTOM_SPACE = 40;
const HOME_BAR_GAP = 6;

/** A drag down counts once it has moved this far, a sideways one never. */
const DRAG_START_DISTANCE = 12;
const DRAG_SIDEWAYS_LIMIT = 24;

const SETTLE_MS = 220;

/** The way up, and the way down again. With reduced motion there's neither. */
const SLIDE_MS = 300;

/** The page has one button before anything else, the X, and that's the first. */
const focusFirst = () => undefined;

type PlusFullScreenPageProps = {
  id: PlusAdId;

  /** Whether it's all the way up. Otherwise no touch and no reader finds it */
  isUp: boolean;

  /** Whether it's on its way down */
  isLeaving: boolean;

  /** Whether the two buttons at the bottom take a tap. The X does once it's up */
  areButtonsOn: boolean;

  /** It has come all the way up */
  onUp: () => void;

  /** It has gone all the way down */
  onGone: () => void;

  /** They want to see the plan */
  onOpen: () => void;

  /** They're done with it: "Not now" or the X */
  onClose: () => void;

  /** They dragged it down, and it's off the screen */
  onDragClose: () => void;
};

/**
 * The page itself, yellow in both themes. The words and the buttons come first:
 * the picture gets the room they leave, and on a short phone with large text
 * there may be none. Should the words not fit either, they scroll above the
 * buttons, and the drag down gives way to that.
 */
function PlusFullScreenPage({
  id,
  isUp,
  isLeaving,
  areButtonsOn,
  onUp,
  onGone,
  onOpen,
  onClose,
  onDragClose,
}: PlusFullScreenPageProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {plan} = usePlus();
  const insets = useSafeAreaInsets();
  // On a desktop browser this is the width of the app's frame, not the window.
  const {windowWidth: appWidth, windowHeight} = useWindowDimensions();
  const {title, text} = getPlusAdTexts(id, plan, translate);

  const [pictureRoom, setPictureRoom] = useState(0);
  const [scrollHeight, setScrollHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const isTooTall =
    scrollHeight > 0 && Math.ceil(contentHeight) > Math.ceil(scrollHeight);
  const pictureScale = Math.min(
    1,
    pictureRoom / PICTURE_HEIGHT,
    appWidth / PICTURE_WIDTH,
  );

  const slideY = useSharedValue(windowHeight);
  useEffect(() => {
    const onEnd = isLeaving ? onGone : onUp;
    slideY.set(
      withTiming(
        isLeaving ? windowHeight : 0,
        {
          duration: SLIDE_MS,
          easing: isLeaving
            ? Easing.in(Easing.cubic)
            : Easing.out(Easing.cubic),
        },
        isFinished => {
          'worklet';

          if (isFinished) {
            runOnJS(onEnd)();
          }
        },
      ),
    );
  }, [isLeaving, windowHeight, slideY, onUp, onGone]);

  // A screen reader starts at the top of the page. The web's focus has a trap.
  const closeRef = useRef<View>(null);
  useEffect(() => {
    if (!isUp || !closeRef.current || getPlatform() === CONST.PLATFORM.WEB) {
      return;
    }
    AccessibilityInfo.sendAccessibilityEvent(closeRef.current, 'focus');
  }, [isUp]);

  const dragY = useSharedValue(0);
  const isClosing = useSharedValue(false);
  const pageStyle = useAnimatedStyle(() => ({
    transform: [{translateY: slideY.get() + dragY.get()}],
  }));
  const drag = useMemo(
    () =>
      Gesture.Pan()
        .withTestId('plus-full-screen-drag')
        .enabled(!isTooTall)
        .activeOffsetY([-Number.MAX_SAFE_INTEGER, DRAG_START_DISTANCE])
        .failOffsetX([-DRAG_SIDEWAYS_LIMIT, DRAG_SIDEWAYS_LIMIT])
        .onUpdate(event => {
          'worklet';

          if (isClosing.get()) {
            return;
          }
          dragY.set(Math.max(0, event.translationY));
        })
        .onEnd(event => {
          'worklet';

          if (isClosing.get()) {
            return;
          }
          if (!shouldDismiss(event.translationY, event.velocityY)) {
            dragY.set(withTiming(0, {duration: SETTLE_MS}));
            return;
          }
          isClosing.set(true);
          dragY.set(
            withTiming(
              windowHeight,
              {
                duration: getCloseDuration(
                  windowHeight - event.translationY,
                  event.velocityY,
                ),
                easing: Easing.out(Easing.quad),
              },
              isFinished => {
                'worklet';

                if (isFinished) {
                  runOnJS(onDragClose)();
                }
              },
            ),
          );
        }),
    [isTooTall, windowHeight, dragY, isClosing, onDragClose],
  );

  return (
    <FocusTrapForModal active={isUp} initialFocus={focusFirst}>
      <View
        role="dialog"
        aria-modal
        accessibilityViewIsModal={isUp}
        accessibilityElementsHidden={!isUp}
        importantForAccessibility={isUp ? 'auto' : 'no-hide-descendants'}
        aria-hidden={!isUp}
        // Until it's up and once it leaves, every touch goes to what's below.
        style={[styles.plusPageLayer, !isUp && styles.pointerEventsNone]}
        testID="plus-full-screen">
        {/* The clock and the battery are dark on the yellow. */}
        {isUp ? (
          <ThemeProvider theme={CONST.THEME.LIGHT}>
            <CustomStatusBarAndBackground isNested />
          </ThemeProvider>
        ) : null}
        <GestureDetector gesture={drag}>
          <Animated.View
            style={[
              styles.plusPage,
              StyleUtils.getMaximumWidth(appWidth),
              StyleUtils.getPaddingTop(insets.top),
              pageStyle,
            ]}
            testID="plus-full-screen-page">
            <View style={styles.plusPageBar}>
              <Text style={styles.plusPageLabel}>
                {translate('plus.ads.label')}
              </Text>
              <PressableWithFeedback
                ref={closeRef}
                accessibilityLabel={translate('common.close')}
                accessibilityRole={CONST.ROLE.BUTTON}
                onPress={onClose}
                style={[
                  styles.plusPageClose,
                  StyleUtils.getBackgroundColorWithOpacityStyle(
                    theme.textOnBrand,
                    CLOSE_DISC_OPACITY,
                  ),
                ]}
                testID="plus-full-screen-close">
                <Icon
                  src={KirokuIcons.Close}
                  width={CLOSE_ICON_SIZE}
                  height={CLOSE_ICON_SIZE}
                  fill={theme.textOnBrand}
                />
              </PressableWithFeedback>
            </View>
            <ScrollView
              style={styles.flex1}
              contentContainerStyle={styles.plusPageContent}
              scrollEnabled={isTooTall}
              bounces={false}
              onLayout={(event: LayoutChangeEvent) =>
                setScrollHeight(event.nativeEvent.layout.height)
              }
              onContentSizeChange={(_width: number, height: number) =>
                setContentHeight(height)
              }
              testID="plus-full-screen-scroll">
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                aria-hidden
                style={styles.plusPagePictureRoom}
                onLayout={(event: LayoutChangeEvent) =>
                  setPictureRoom(event.nativeEvent.layout.height)
                }
                testID="plus-full-screen-picture-room">
                {pictureScale >= MIN_PICTURE_SCALE ? (
                  <View
                    style={[
                      styles.plusPagePicture(
                        PICTURE_WIDTH,
                        PICTURE_HEIGHT,
                        pictureScale,
                      ),
                      StyleUtils.getMarginTop(
                        (pictureRoom - PICTURE_HEIGHT * pictureScale) *
                          SHARE_ABOVE_PICTURE,
                      ),
                    ]}
                    testID="plus-full-screen-picture">
                    {/* A dark calendar on the yellow, whatever theme the app is
                      in. */}
                    <ThemeProvider theme={CONST.THEME.DARK}>
                      <ThemeStylesProvider>
                        <View style={styles.plusPageCard}>
                          <PlusAdPicture id={id} isLarge />
                        </View>
                      </ThemeStylesProvider>
                    </ThemeProvider>
                    <View style={styles.plusPageCoin}>
                      <PlusCoin size={COIN_SIZE} />
                    </View>
                  </View>
                ) : null}
              </View>
              <View style={styles.plusPageWords}>
                <Text role={CONST.ROLE.HEADING} style={styles.plusPageTitle}>
                  {title}
                </Text>
                <Text style={styles.plusPageText}>{text}</Text>
              </View>
            </ScrollView>
            <View
              style={[
                styles.plusPageButtons,
                !areButtonsOn && styles.pointerEventsNone,
                StyleUtils.getPaddingBottom(
                  Math.max(MIN_BOTTOM_SPACE, insets.bottom + HOME_BAR_GAP),
                ),
              ]}
              testID="plus-full-screen-buttons">
              <Button
                large
                text={translate('plus.ads.seePlus')}
                onPress={onOpen}
                shouldUseDefaultHover={false}
                innerStyles={styles.plusPageButton}
                textStyles={styles.plusPageButtonText}
                testID="plus-full-screen-open"
              />
              <Button
                large
                text={translate('plus.ads.notNow')}
                onPress={onClose}
                shouldUseDefaultHover={false}
                innerStyles={styles.bgTransparent}
                textStyles={styles.plusPageQuietButtonText}
                testID="plus-full-screen-not-now"
              />
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </FocusTrapForModal>
  );
}

PlusFullScreenPage.displayName = 'PlusFullScreenPage';

export default PlusFullScreenPage;
