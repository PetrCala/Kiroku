import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, Image, Platform, StyleSheet} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import BootSplash from '@libs/BootSplash';
import type {LogoLayout} from '@libs/BootSplash/types';
import StartupMetrics from '@libs/StartupMetrics';
import type {
  SplashScreenHiderProps,
  SplashScreenHiderReturnType,
} from './types';

// Shrink-out: the centered logo shrinks while the overlay fades, revealing
// whatever is underneath.
const SHRINK_SCALE_MS = 200;
const SHRINK_FADE_MS = 250;

// How long the release waits for a logo that hasn't been displayed yet.
const LOGO_WAIT_MS = 500;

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
  const StyleUtils = useStyleUtils();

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

  // Android draws its splash in a window of its own, which can be larger than
  // the view React fills. So the native side says where the logo is, and the
  // overlay's logo isn't rendered until that is known.
  const [logoLayout, setLogoLayout] = useState<LogoLayout>();
  useEffect(() => {
    BootSplash.getLogoLayout().then(setLogoLayout);
  }, []);

  // The overlay's logo is in its native view. Until then the native splash must
  // stay: dissolving onto an overlay whose logo isn't there yet shows bare
  // yellow and then the logo popping in (the gap 2c4c91348 fixed).
  //
  // Both platforms emit `onLoad` from the UI thread, right where the image is
  // put into its view: on iOS in the call that sets the UIImage
  // (RCTImageComponentView didReceiveImage), on Android after Fresco has set the
  // drawable. BootSplash.hide() runs on that same thread, later, so the dissolve
  // can't start before the logo is in the hierarchy.
  const [isLogoDisplayed, setIsLogoDisplayed] = useState(false);
  const markLogoDisplayed = useCallback(() => setIsLogoDisplayed(true), []);

  // The early dissolve. The native splash and this overlay show the same image
  // in the same place, so the 250ms native dissolve is invisible; running it
  // here rather than at the release takes it off the cold start.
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

    // BootSplash.hide() runs a 250ms cross-dissolve on the native side
    // (fade=1 in RCTBootSplash.mm; the Android dialog fades its content over a
    // translucent window).
    // On iOS the dissolve forces the React tree underneath the storyboard view
    // to render for its AFTER state, which masks Fabric's incremental mounting
    // cascade (proxy → GestureHandlerRootView → SplashScreenHider). The AFTER
    // state is this overlay, opaque, not the app.
    //
    // Usually the dissolve started early (see the effect above) and has
    // already finished by now, so this is a resolved promise. If the gate
    // opened first, or the logo never reported, it starts here.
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
    // The gate is open: everything after this point is the hide itself, so this
    // is the boundary between "waiting for data" and "playing an animation".
    StartupMetrics.mark('splashHideStart');
  }, [shouldHideSplash]);

  // A signed-out boot opens the gate about 20ms after mount, often before the
  // logo is in place. A logo that never comes must not hold the splash.
  useEffect(() => {
    if (!shouldHideSplash) {
      return undefined;
    }
    if (isLogoDisplayed) {
      hide();
      return undefined;
    }
    const timer = setTimeout(hide, LOGO_WAIT_MS);
    return () => clearTimeout(timer);
  }, [shouldHideSplash, isLogoDisplayed, hide]);

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.splashScreenHider,
        StyleUtils.getOpacityStyle(opacity),
      ]}>
      <Animated.View
        style={[
          StyleUtils.getTransformScaleStyle(scale),
          StyleUtils.getLeft(logoLayout?.offsetX ?? 0),
          StyleUtils.getTop(logoLayout?.offsetY ?? 0),
        ]}>
        {/*
          Both platforms load the very image the native splash draws, by the name
          of the native asset. Any other source (Metro PNG, SVG) has different
          pixels, which shows as a logo "blink" at the dissolve even when position
          and size match.
        */}
        {Platform.OS === 'ios' && (
          // The string-uri form falls through to [UIImage imageNamed:], the same
          // UIImage instance the BootSplash storyboard's UIImageView renders.
          <Image
            source={{uri: 'BootSplashLogo'}}
            style={styles.splashScreenLogo}
            resizeMode="contain"
            onLoad={markLogoDisplayed}
          />
        )}
        {Platform.OS === 'android' && !!logoLayout && (
          // The drawable has a transparent margin around the logo, and a badge
          // on it in every build but production.
          <Image
            source={{uri: 'bootsplash_logo'}}
            style={StyleUtils.getWidthAndHeightStyle(logoLayout.size)}
            resizeMode="contain"
            onLoad={markLogoDisplayed}
          />
        )}
      </Animated.View>
    </Animated.View>
  );
}

SplashScreenHider.displayName = 'SplashScreenHider';

export default SplashScreenHider;
