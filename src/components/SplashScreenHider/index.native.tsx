import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  Image,
  Platform,
  StyleSheet,
} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import ImageSVG from '@components/ImageSVG';
import SplashScreenStateContext from '@context/global/SplashScreenStateContext';
import useThemeStyles from '@hooks/useThemeStyles';
import BootSplash from '@libs/BootSplash';
import * as FeatureFlags from '@libs/FeatureFlags';
import StartupMetrics from '@libs/StartupMetrics';
import type {
  SplashScreenHiderProps,
  SplashScreenHiderReturnType,
} from './types';

// Storyboard asset is 108pt (108/216/324 at 1×/2×/3×). The JS overlay
// renders the logo at the same size so the native → JS handoff is seamless.
const LOGO_SIZE = 108;

// Shrink-out (every path except the signed-out cold-boot handoff): the centered
// logo shrinks while the overlay fades, revealing whatever is underneath.
const SHRINK_SCALE_MS = 200;
const SHRINK_FADE_MS = 250;

// Handoff (signed-out cold boot): the splash logo flies from screen center into
// the InitialScreen logo slot, then the whole overlay fades, crossfading the
// splash logo onto the settled in-app logo already rendered at the same spot,
// so launch → initial screen reads as one continuous scene.
const HANDOFF_FLIGHT_MS = 450;
const HANDOFF_REVEAL_MS = 220;
// Decelerating curve so the logo eases into the slot rather than stopping dead.
const HANDOFF_FLIGHT_EASING = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Plays the boot splash out in two steps. First the native splash dissolves
 * onto this overlay, which is drawn to match it, as soon as the gate allows
 * (`canDissolveNativeSplash`) and the overlay's logo is in its native view.
 * Then, once `shouldHideSplash` flips, the overlay plays its exit and uncovers
 * the app. Between the two this overlay is the only thing covering the app.
 * Deciding when is the boot gate's job (`useBootGate`), including the 15s
 * force-hide net; this component only animates, so it hides exactly once
 * whatever the gate does.
 */
function SplashScreenHider({
  onHide = () => {},
  shouldHideSplash,
  canDissolveNativeSplash = false,
}: SplashScreenHiderProps): SplashScreenHiderReturnType {
  const styles = useThemeStyles();
  const {logoHandoffTargetRef, setIsLogoHandoffActive} = useContext(
    SplashScreenStateContext,
  );

  // Use React Native's Animated API (not Reanimated). Reanimated 4 on Fabric
  // binds animated styles via a worklet that may not execute on the first
  // commit, leaving the outer View briefly rendered with opacity 0, the
  // source of the visible "flash" at the handoff in the old design. RN's
  // Animated applies initial values synchronously on first render, so the
  // first paint is at opacity 1 / scale 1 deterministically.
  // useMemo with an empty dep array creates the Animated.Value once per
  // mount. Avoids `useRef(new Animated.Value(1)).current` which trips
  // the react-hooks/refs lint rule (ref access during render).
  const opacity = useMemo(() => new Animated.Value(1), []);
  const scale = useMemo(() => new Animated.Value(1), []);
  // Translation from screen center toward the logo slot, used only on the
  // handoff path; stays 0 for the shrink-out so its transform matches the old
  // scale-only behavior exactly.
  const translateX = useMemo(() => new Animated.Value(0), []);
  const translateY = useMemo(() => new Animated.Value(0), []);

  const hideHasBeenCalled = useRef(false);

  // The native dissolve, started at most once. Kept so the exit can wait for
  // the same promise rather than calling BootSplash.hide() a second time: a
  // second call during the dissolve resolves at once on Android (the dialog
  // reference is already cleared), which would let the two animations overlap.
  const nativeDissolveRef = useRef<Promise<void> | null>(null);
  const startNativeDissolve = useCallback(() => {
    // Not `??=`: React Compiler can't lower it and would skip this component.
    const dissolve = nativeDissolveRef.current ?? BootSplash.hide();
    nativeDissolveRef.current = dissolve;
    return dissolve;
  }, []);

  // The overlay's logo is in its native view. Until then the native splash must
  // stay: dissolving onto an overlay whose logo isn't there yet shows bare
  // yellow and then the logo popping in (the gap 2c4c91348 fixed).
  //
  // Both platforms report this from the UI thread, right where the image is
  // assigned: on iOS RN's Image emits `onLoad` in the call that sets the
  // UIImage (RCTImageComponentView didReceiveImage), on Android expo-image
  // emits `onDisplay` after it sets the drawable (its `onLoad` comes one
  // message earlier, when Glide has only decoded the image, so it isn't used).
  // BootSplash.hide() runs on that same thread, later, so the dissolve can't
  // start before the logo is in the hierarchy. The logo and the overlay's
  // yellow come from one commit, so they are mounted together.
  //
  // If the logo never reports, the dissolve waits for the release, which is
  // the old order.
  const [isLogoDisplayed, setIsLogoDisplayed] = useState(false);
  const markLogoDisplayed = useCallback(() => setIsLogoDisplayed(true), []);

  // The early dissolve. The native splash and this overlay match pixel for
  // pixel (same BootSplashLogo UIImage on iOS, same splash art on Android), so
  // the 250ms native dissolve is invisible; running it here rather than at the
  // release takes it off the cold start.
  //
  // `requestAnimationFrame` is a zero-delay timer on the New Architecture, run
  // on the next display tick, so this is at most one frame of margin for the
  // logo's first draw (Android draws it on the traversal after the drawable is
  // set). The ordering above is the guarantee, not this wait.
  useEffect(() => {
    if (!canDissolveNativeSplash || !isLogoDisplayed) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      startNativeDissolve();
    });
    return () => cancelAnimationFrame(frame);
  }, [canDissolveNativeSplash, isLogoDisplayed, startNativeDissolve]);

  // Reduce-motion picks between the handoff and the shrink-out, and reading it
  // is a bridge round trip. Kick the read off at mount so `hide` can take the
  // answer from a ref instead of paying for that round trip on the launch
  // critical path. The in-flight promise is kept too: if `hide` somehow runs
  // before the read lands, awaiting it yields the correct answer rather than a
  // guess.
  const reduceMotionRef = useRef<boolean | null>(null);
  const reduceMotionPromiseRef = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    reduceMotionPromiseRef.current = AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(isEnabled => {
        reduceMotionRef.current = isEnabled;
        return isEnabled;
      });
  }, []);

  const hide = useCallback(() => {
    if (hideHasBeenCalled.current) {
      return;
    }

    hideHasBeenCalled.current = true;
    // The gate is open: everything after this point is the hide itself, so this
    // is the boundary between "waiting for data" and "playing an animation".
    StartupMetrics.mark('splashHideStart');

    // The unchanged shrink-out: logo scales to nothing while the overlay fades.
    // Every non-handoff path lands here, and it never depends on the logo slot,
    // so it can't be stranded waiting for a target that never arrives.
    const shrinkOut = () => {
      Animated.parallel([
        Animated.timing(scale, {
          toValue: 0,
          duration: SHRINK_SCALE_MS,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: SHRINK_FADE_MS,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start(({finished}) => {
        if (finished) {
          onHide();
        }
      });
    };

    // BootSplash.hide() runs a 250ms cross-dissolve on the native side
    // (fade=1 in RCTBootSplash.mm; the Android dialog fades its window alpha).
    // On iOS the dissolve forces the React tree underneath the storyboard view
    // to render for its AFTER state, which masks Fabric's incremental mounting
    // cascade (proxy → GestureHandlerRootView → SplashScreenHider). The AFTER
    // state is this overlay, opaque, not the app.
    //
    // Usually the dissolve started early (see the effect above) and has
    // already finished by now, so this is a resolved promise. If the gate
    // opened first, or the logo never reported, it starts here, which is the
    // old order.
    //
    // After the native dissolve resolves, either fly the logo into the
    // InitialScreen slot (signed-out cold boot) or fall back to the
    // shrink-out (authenticated boot, reduced motion, or no slot reported).
    //
    // The JS animation deliberately starts only once the dissolve resolves.
    // Running it in parallel would move or fade the overlay logo while the
    // storyboard's own logo is still on screen at a decreasing alpha, so the
    // two would separate instead of matching pixel for pixel; and on the
    // shrink-out path the overlay's fade would uncover the app while the
    // native layer is still fading over it.
    startNativeDissolve().then(async () => {
      const target = logoHandoffTargetRef.current;
      // Resolved by the mount effect above, so on every real launch this is a
      // ref read. The await covers only the race where the probe has not
      // landed yet, and it settles against the promise already in flight.
      const reduceMotionEnabled =
        reduceMotionRef.current ??
        (await (reduceMotionPromiseRef.current ?? Promise.resolve(false)));

      // Handoff only when the fly-in feature is enabled, the signed-out tree
      // reported a usable logo slot, and motion isn't reduced. Otherwise keep
      // today's hide. With LOGO_FLY_IN off, every path shrinks out and the
      // in-app logo plays its full assembly + liquid-fill entrance.
      if (
        !FeatureFlags.isEnabled('LOGO_FLY_IN') ||
        !target ||
        target.width <= 0 ||
        target.height <= 0 ||
        reduceMotionEnabled
      ) {
        shrinkOut();
        return;
      }

      // The overlay is full-window and centers the logo, so its center is the
      // window center. (iOS SafeArea only insets left/right, and cold boot is
      // portrait, so there's no vertical offset to account for.)
      const {width: windowWidth, height: windowHeight} =
        Dimensions.get('window');
      const slotCenterX = target.x + target.width / 2;
      const slotCenterY = target.y + target.height / 2;
      const dx = slotCenterX - windowWidth / 2;
      const dy = slotCenterY - windowHeight / 2;
      // KirokuLogoSvg preserves aspect ratio (meet), so the visible mark is
      // bounded by the slot's smaller side. The splash logo and the in-app logo
      // derive from the same master art, so scaling the 108pt splash frame to
      // that size lands the two marks on top of each other.
      const targetScale = Math.min(target.width, target.height) / LOGO_SIZE;

      // Tell the in-app logo to render settled underneath; the opaque overlay
      // still masks it until the reveal fade below.
      setIsLogoHandoffActive(true);

      Animated.parallel([
        Animated.timing(translateX, {
          toValue: dx,
          duration: HANDOFF_FLIGHT_MS,
          easing: HANDOFF_FLIGHT_EASING,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: dy,
          duration: HANDOFF_FLIGHT_MS,
          easing: HANDOFF_FLIGHT_EASING,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: targetScale,
          duration: HANDOFF_FLIGHT_MS,
          easing: HANDOFF_FLIGHT_EASING,
          useNativeDriver: true,
        }),
      ]).start(({finished}) => {
        if (!finished) {
          return;
        }
        // Reveal: fade the whole overlay (yellow bg + splash logo) out. Because
        // the settled in-app logo sits at the same spot and size, the splash
        // logo crossfades onto it with no positional pop and no hard cut to
        // expose the storyboard-PNG vs SVG rasterization difference.
        Animated.timing(opacity, {
          toValue: 0,
          duration: HANDOFF_REVEAL_MS,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }).start(({finished: revealFinished}) => {
          if (revealFinished) {
            onHide();
          }
        });
      });
    });
  }, [
    onHide,
    opacity,
    scale,
    translateX,
    translateY,
    logoHandoffTargetRef,
    setIsLogoHandoffActive,
    startNativeDissolve,
  ]);

  useEffect(() => {
    if (!shouldHideSplash) {
      return;
    }
    hide();
  }, [shouldHideSplash, hide]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.splashScreenHider, {opacity}]}>
      <Animated.View style={{transform: [{translateX}, {translateY}, {scale}]}}>
        {Platform.OS === 'ios' ? (
          // iOS: load BootSplashLogo from the asset catalog via
          // [UIImage imageNamed:]. The string-uri form falls through to
          // exactly the same UIImage instance the BootSplash storyboard's
          // own UIImageView renders: same anti-aliasing, same edge alpha,
          // same color profile. Critical: any other source (Metro PNG, SVG
          // via react-native-svg, etc.) produces pixel-level differences
          // from the storyboard render that show as a logo "blink" at the
          // cross-dissolve boundary, even though positions and sizes match.
          <Image
            source={{uri: 'BootSplashLogo'}}
            style={{width: LOGO_SIZE, height: LOGO_SIZE}}
            resizeMode="contain"
            onLoad={markLogoDisplayed}
          />
        ) : (
          // The chip splash master (mascot on a white rounded card), rendered
          // untinted so the overlay matches the native bootsplash_logo.png
          // pixel for pixel; the bare mascot's yellow body would vanish on
          // the yellow splash backdrop.
          <ImageSVG
            contentFit="fill"
            style={{width: LOGO_SIZE, height: LOGO_SIZE}}
            src={KirokuIcons.LogoSplash}
            onDisplay={markLogoDisplayed}
          />
        )}
      </Animated.View>
    </Animated.View>
  );
}

SplashScreenHider.displayName = 'SplashScreenHider';

export default SplashScreenHider;
