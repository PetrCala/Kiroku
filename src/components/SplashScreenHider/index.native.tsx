import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, Image, Platform, StyleSheet} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import ImageSVG from '@components/ImageSVG';
import useThemeStyles from '@hooks/useThemeStyles';
import BootSplash from '@libs/BootSplash';
import StartupMetrics from '@libs/StartupMetrics';
import type {
  SplashScreenHiderProps,
  SplashScreenHiderReturnType,
} from './types';

// Storyboard asset is 108pt (108/216/324 at 1×/2×/3×). The JS overlay
// renders the logo at the same size so the native → JS handoff is seamless.
const LOGO_SIZE = 108;

// Shrink-out: the centered logo shrinks while the overlay fades, revealing
// whatever is underneath.
const SHRINK_SCALE_MS = 200;
const SHRINK_FADE_MS = 250;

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

  const hide = useCallback(() => {
    if (hideHasBeenCalled.current) {
      return;
    }

    hideHasBeenCalled.current = true;
    // The gate is open: everything after this point is the hide itself, so this
    // is the boundary between "waiting for data" and "playing an animation".
    StartupMetrics.mark('splashHideStart');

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
    // The JS animation deliberately starts only once the dissolve resolves.
    // Running it in parallel would shrink the overlay logo while the
    // storyboard's own logo is still on screen at a decreasing alpha, so the
    // two would separate instead of matching pixel for pixel, and the
    // overlay's fade would uncover the app while the native layer is still
    // fading over it.
    startNativeDissolve().then(() => {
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
    });
  }, [onHide, opacity, scale, startNativeDissolve]);

  useEffect(() => {
    if (!shouldHideSplash) {
      return;
    }
    hide();
  }, [shouldHideSplash, hide]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.splashScreenHider, {opacity}]}>
      <Animated.View style={{transform: [{scale}]}}>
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
