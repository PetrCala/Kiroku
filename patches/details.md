# Patches

This directory contains patches applied to `node_modules/` by [`patch-package`](https://github.com/ds300/patch-package) during `postinstall`. Each patch monkey-patches a third-party dependency to fix a bug or work around behavior we can't change upstream. **Always document a new patch here when adding one**, including why it exists, what upstream issue/PR (if any) tracks it, and when it can be removed.

Patches are named `<package>+<version>+<NNN>+<short-description>.patch` so `patch-package` knows which version they apply to.

## `@firebase/auth`

### `@firebase+auth+1.7.8+001+background-boot-user-reload.patch`

- **Reason**: During auth initialization the SDK reloads the persisted user over the network (`reloadAndSetCurrentUserOrClear` -> `_reloadWithoutSaving`: a token refresh when the ID token has expired, which it usually has on a cold start, then `accounts:lookup`) and only emits the first `onAuthStateChanged` once that settles. Kiroku's whole boot sequence (the splash gate, InitialScreen auto-login, the Home redirect) waits on that emission, so every signed-in cold start paid those round trips: about 0.7 s at the median in Firebase Performance (Dec 2026), roughly half of the time to the splash gate, and most of the boots that were still on the splash after 3 s in Crashlytics. On a black-holed network (VPN tunnel with no internet behind it, captive portal) the SDK's own `NetworkTimeout` would hold it for 30-60 s. The patch emits the persisted user immediately and runs the same reload in the background. When the reload succeeds it persists the refreshed user and notifies listeners, as the public `reload()` does, so `onIdTokenChanged` sees fresh profile fields (such as `emailVerified`). When the server says the session is gone (`user-disabled`, `user-token-expired`, `user-not-found`, `invalid-user-token`, `invalid-refresh-token`) it signs out, which is where the stock code would have dropped the user before emitting. Any other failure (offline, a black-holed network, a 5xx) keeps the persisted user. The stock code keeps the user only on a network error; a 5xx no longer signs anyone out. The background chain consumes its own failures, so no boot leaves an unhandled rejection. Applied to both bundles Kiroku loads: `dist/rn` (native via Metro's `react-native` main field) and `dist/esm2017` (web via webpack's `browser` field). It replaces `001+bound-boot-user-reload`, which capped the same reload at 3 s but still made the first emission wait on it. A `node_modules` that still has that older patch applied can't take this one: reinstall the package (`rm -rf node_modules/@firebase/auth && npm install`).
- **Upstream PR/issue**: 🛑 (long-standing behavior; see e.g. [firebase/firebase-js-sdk#4635](https://github.com/firebase/firebase-js-sdk/issues/4635))
- **Removable when**: the SDK exposes a way to skip or bound the initialization-time user reload (or emits the persisted user before revalidating).

## `expo-image-picker`

### `expo-image-picker+17.0.8+001+hand-over-after-dismissal.patch`

- **Reason**: On iOS the picker handed the photo over first and closed second. Whoever was waiting for the photo could then open a screen while the picker's sheet was still sliding away, and iOS drops a screen presented at that moment without an error. The profile photo's crop screen (`PhotoCropModal`) opens right after a pick, so it would sometimes not appear. The patch hands the photo over when the sheet has closed. Session photos go through the same code and start loading that much later, a fraction of a second.
- **Upstream PR/issue**: 🛑 (no tracking issue filed; `main` still had the old order on 2026-12-28)
- **Removable when**: Expo hands the result over after the dismissal, or nothing opens a modal after a pick.

## `expo-modules-core`

### `expo-modules-core+3.0.18+001+disableViewRecycling.patch`

- **Reason**: Disables React Native view recycling for Expo modules. Expo Modules' Fabric view manager re-uses (recycles) view instances when they leave/re-enter the tree; some of our components hold per-instance native state that doesn't survive recycle correctly, causing visual glitches and crashes on the re-mount.
- **Upstream PR/issue**: 🛑 (no tracking issue filed)
- **Removable when**: Expo Modules adds an opt-out flag for view recycling, or we migrate off the affected components.

## `react-native`

### `react-native+0.81.4.patch`

> **Android builds consume this patch as a prebuilt artifact.** Two hunks touch Kotlin under
> `ReactAndroid` (`AlertFragment.kt`, `ReactScrollViewHelper.kt`), so the patched `react-android`
> AAR is built and published once per patch set by the `Publish React Native Android Artifacts`
> workflow, keyed on a hash of every `react-native+*.patch` file. If you edit, add or remove a React
> Native patch, dispatch that workflow before merging: Android CI fails on purpose while no
> published artifact matches the new hash. See `gradleUtils/patchedArtifactsSettings.gradle`.

- **Reason**: Pre-existing core-RN patch carried since the RN 0.81 upgrade. Multi-purpose. _TODO: split into named single-purpose patches and document each section._
- **Upstream PR/issue**: 🛑
- **Removable when**: each contained workaround is fixed upstream or moved to a more targeted patch.

### `react-native+0.81.4+001+clean-visual-layers-on-recycle.patch`

- **Reason**: Backport of upstream's Fabric view-recycling fix (iOS only, Objective-C++). `RCTViewComponentView.prepareForRecycle` left a recycled view's visual sublayers attached (`_borderLayer`, `_backgroundColorLayer`, `_outlineLayer`, `_filterLayer`, box-shadow and background-image layers). A reused view normally replaces them in `invalidateLayer`, but that method returns early for a zero-size view, so the stale layer stays, and the unguarded `_borderLayer.frame = self.layer.bounds` in `updateLayoutMetrics` makes Core Animation shrink it to nothing with its default implicit animation (0.25 s). In Kiroku this was the hairline that flew off the bottom-left of the screen on every friend-profile open: the previous visit's common-friends row border (`styles.borderBottom`), reused by one of the childless `collapsable={false}` modal wrapper views that `ManageFriendPopover` mounts below the scroll view. It applies after `react-native+0.81.4.patch` (patch-package orders an unsequenced patch first) and edits the same function. Adding it changes the React Native patches hash, so the Android artifact note above applies even though no Android code changes.
- **Upstream PR/issue**: [facebook/react-native#54484](https://github.com/facebook/react-native/pull/54484) (fixes [facebook/react-native#54204](https://github.com/facebook/react-native/issues/54204)), first released in React Native 0.84.
- **Removable when**: React Native is upgraded to 0.84 or later.

### `react-native+0.81.4+002+nested-update-limit-false-positive.patch`

- **Reason**: React 19.1.0 throws `Maximum update depth exceeded` at updates that don't loop. It counts every commit that leaves a Sync, InputContinuous or Default lane pending, even for work that commit didn't schedule, and only resets after a commit that leaves none. About 50 unrelated updates in a row can trip it, and the next `setState` (in 1.0.2, the second half of a button press) crashes the app. The patch resets the count when an update is scheduled outside the render and commit phases; real loops are scheduled inside them and still throw. JS only, applied to the three Fabric renderers (`dev`, `prod`, `profiling`). Web (`react-dom`) is not patched. Guarded by `__tests__/unit/ReactNestedUpdateLimit.test.tsx`.
- **Upstream PR/issue**: [react/react#38428](https://github.com/react/react/issues/38428), fix proposed and not yet merged in [react/react#38429](https://github.com/react/react/pull/38429).
- **Removable when**: the React renderer bundled with React Native includes that fix (check whether the test passes without the patch).

### `react-native+0.81.4+003+flatten-moved-hermes-tarball.patch`

- **Reason**: Android source builds of React Native fail at `configureBuildForHermes` since `facebook/hermes` moved to `meta/hermes`. The Hermes tarball's top-level folder is named after the repository owner, and `unzipHermes` only flattened `facebook-hermes-<SHA>`, so `sdks/hermes` had no `CMakeLists.txt`. The patch flattens the top-level folder whatever its name, as React Native `main` does. It affects the `Publish React Native Android Artifacts` workflow and local from-source builds only, not the app.
- **Upstream PR/issue**: [react/react-native#59587](https://github.com/react/react-native/issues/59587).
- **Removable when**: the installed React Native release flattens the tarball without matching the owner name.

### `react-native+0.81.4+004+soft-log-missing-view-state.patch`

- **Reason**: Stops the fatal Android crash `RetryableMountingLayerException: Unable to find viewState for tag N`. `SurfaceMountingManager` throws when an update arrives for a view that is no longer registered, and only view commands are retried, so the exception kills the app. The patch makes `updateProps`, `updateState`, `updatePadding`, `updateLayout` and `updateOverflowInset` log a soft exception and skip that one update. All five are needed: a batch runs them in that order, so a view missing in one is missing in the next. The soft exception goes to logcat only, not to Crashlytics. `addViewAt` still throws the same message, on purpose: skipping an insert leaves the parent a child short, and the next sibling's insert then crashes.
- **What it doesn't fix**: why the view is missing. One cause is fixed by the next patch, `005`. Another is not: when React Native merges two commits into one batch it moves deletes to the end, so a delete followed by a create of the same tag removes the new view (see the `FIXME` in `FabricMountingManager.cpp`). Later updates to that view are skipped, but adding a child to it or moving it still crashes in `addViewAt`.
- **Don't port the fix for that as it is**: [Expensify/App#101057](https://github.com/Expensify/App/pull/101057) adds a field to the C++ class `MountingTransaction`. It was tried here as patch `006`, and Android crashed on launch: `react-native-screens` creates that class too, and its library was still compiled for the old, smaller one. Find out why before changing any C++ class that other libraries use, and launch the app before merging.
- **Upstream PR/issue**: [facebook/react-native#49077](https://github.com/facebook/react-native/issues/49077). React Native 0.86 guards `updateProps` and `updateLayout`; `main` guards all five.
- **Cherry-picked from**: [Expensify/App#84303](https://github.com/Expensify/App/pull/84303) (`updateProps`) and their later 0.86 patch (`updateOverflowInset`), extended to the other three.
- **Removable when**: the installed React Native release uses `getNullableViewState` in all five methods.

### `react-native+0.81.4+005+finish-queued-delete-on-recreate.patch`

- **Reason**: Fixes one cause of the crash that `004` guards against. When a view is deleted while it is touched, `SurfaceMountingManager.deleteView` keeps it and queues the delete until the touch ends. If the same tag is created again before that, `createView` found the old view, returned early and left the delete in the queue. When the finger lifted, the delete removed the live view, and the next update for it threw `Unable to find viewState for tag N`. The patch makes `createView` finish the queued delete first and then create the view as usual. The tag stays marked as touched, so if the new view is deleted during the same touch, that delete is queued as before.
- **Upstream PR/issue**: 🛑 (no tracking issue; React Native `main` has the same code). The queue itself comes from [facebook/react-native#44610](https://github.com/facebook/react-native/issues/44610).
- **Cherry-picked from**: [Expensify/App#106278](https://github.com/Expensify/App/pull/106278), ported from Kotlin to the Java file in 0.81.4.
- **Removable when**: the installed React Native release clears the queued delete when the tag is created again.

## `react-native-calendars`

### `react-native-calendars+1.1304.1.patch`

- **Reason**: The library's `Calendar` component snapshots its derived stylesheet into a `useRef(styleConstructor(theme))` at first mount (`src/calendar/index.js:26`). The ref initializer runs exactly once, so subsequent `theme` prop changes are ignored: the cached `style.current` keeps the original colors forever. In Kiroku this surfaces as the sessions calendar frame (background, month text, arrows) staying in light mode after a theme transition (e.g. cold launch with empty Onyx → Firebase preferences hydrate to "dark"); the day cells we render via the custom `dayComponent` slot follow theme correctly because they consume `useThemeStyles` / `useStyleUtils` from React context, so the calendar ends up partially themed. The patch replaces `useRef` with `useMemo(() => styleConstructor(theme), [theme])` and rewrites the six `style.current.X` reads to plain `style.X`.
- **Upstream PR/issue**: 🛑 (no tracking issue filed; behavior reproduces against `react-native-calendars` 1.1304.1).
- **Removable when**: upstream switches the cached stylesheet to recompute on theme change, or we migrate off this calendar library.

## `react-native-reanimated`

### `react-native-reanimated+4.2.1+001+catch-all-exceptions-on-stoi.patch`

- **Reason**: Reanimated's `LayoutAnimationsProxy_Legacy::transferConfigFromNativeID` parses a `nativeID` string via `std::stoi`. The original code caught only `std::invalid_argument` and `std::out_of_range`, but the implementation can throw other exception types (e.g. `std::bad_alloc`) which propagate up and crash the app. This patch broadens the `catch` clause to catch-all (`...`) so layout-animation registration never aborts the process due to a malformed nativeID.
- **Upstream PR/issue**: 🛑
- **Cherry-picked from**: [Expensify/App `patches/react-native-reanimated/`](https://github.com/Expensify/App/tree/main/patches/react-native-reanimated), introduced in their [RN 0.76 upgrade PR](https://github.com/Expensify/App/pull/51475).
- **Removable when**: Reanimated upstream broadens or removes the `stoi` call in a future release.

## `react-native-safe-area-context`

### `react-native-safe-area-context+5.4.0+001+compile-with-react-native-flags.patch`

- **Reason**: Stops an Android crash while the app starts. React Native 0.81 compiles its C++ with `RN_SERIALIZABLE_STATE` on Android, which adds a field (`rawProps`) to every component's `Props`. The app is compiled with it, and version 5.4.0 of this library isn't. So the two disagree on where the fields of `RNCSafeAreaViewProps` are. When React Native registers its components at start, the library makes such an object, the app destroys it, and the app frees memory at an address that was never set. Whether that crashes depends on what happens to lie there. In Crashlytics it's a SIGABRT in `libc.so`. The patch makes the library use `target_compile_reactnative_options`, as `react-native-screens`, `react-native-svg` and the slider already do.
- **Upstream PR/issue**: [AppAndFlow/react-native-safe-area-context#653](https://github.com/AppAndFlow/react-native-safe-area-context/pull/653), in 5.6.0. This is the part of it that React Native 0.80 and newer need.
- **Removable when**: the library is on 5.6.0 or newer.

## `react-native-worklets`

### `react-native-worklets+0.7.2+001+fix-app-crash-SerializableRemoteFunction.patch`

- **Reason**: Fixes a SIGSEGV crash in the `SerializableRemoteFunction` destructor caused by a data race on `globalMarkdownWorkletRuntime`. The fix replaces the stored `jsi::Value` function reference with an ID-based lookup via a `__remoteFunctionCache` map, avoiding the unsafe cross-thread `~jsi::Value()` call during runtime teardown.
- **Upstream PR/issue**: N/A (patch authored by the `react-native-worklets` maintainer in [Expensify/react-native-live-markdown#752 (comment)](https://github.com/Expensify/react-native-live-markdown/pull/752#issuecomment-3953415007)).
- **Cherry-picked from**: [Expensify/App `patches/react-native-worklets/`](https://github.com/Expensify/App/tree/main/patches/react-native-worklets). They introduced it in [#83792](https://github.com/Expensify/App/pull/83792) for [issue #82146](https://github.com/Expensify/App/issues/82146).
- **Removable when**: a `react-native-worklets` release lands containing the equivalent fix (any version > 0.7.2 that resolves the upstream `__remoteFunctionCache` race).

> **Note**: the separate cold-start watchdog deadlock (the reason we're pinned to 0.7.2 in the first place) is _not_ fixed by this patch. It's fixed by being on 0.7.x at all: the `Shareable.cpp` lock-order inversion was introduced in 0.8.x. See the version pins in `package.json`.
