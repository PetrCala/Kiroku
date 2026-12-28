# The iOS bundle id, `com.kiroku.app`

iOS moved here from the React Native template id, `org.reactjs.native.example.alcohol-tracker`. The app is in the App Store under the new id. This records the current ids, what is bound to them, and the traps.

## Current ids

| What                                  | Id                                                               |
| ------------------------------------- | ---------------------------------------------------------------- |
| App (App Store, TestFlight)           | `com.kiroku.app`                                                 |
| Ad hoc build                          | `com.kiroku.app.adhoc` ([why](./IOS_ADHOC_COEXIST.md))           |
| Watch app                             | `com.kiroku.app.watchkitapp`, `…adhoc.watchkitapp`               |
| Live Activity extension               | `com.kiroku.app.LiveActivity`, `…adhoc.LiveActivity`             |
| Simulator                             | `com.kiroku.app.$(PRODUCT_NAME:rfc1034identifier)`               |
| App Store Connect record              | `6670502234` (SKU `kiroku-ios-app`), developer team `L357YP9W28` |
| Old record, never edit or submit      | `6466886157` ("Kiroku Legacy")                                   |
| Android `applicationId` (independent) | `com.alcohol_tracker`                                            |

The simulator id differs on purpose: only `[sdk=iphoneos*]` builds carry the real one. See [`scripts/set-simulator-bundle-id.rb`](../scripts/set-simulator-bundle-id.rb).

## What must not be undone

**Don't change the bundle id again.** To iOS a different id is a different app: nobody updates into it, everything stored only on the device is lost (the offline queue and unsynced drinks included), and product ids can't follow (section 5).

**`com.kiroku.app` is its own Sign in with Apple primary App ID.** Apple scopes the `sub` it returns to the primary App ID, so grouping it under another one, or signing in through a new primary, makes Firebase see a returning Apple user as a different account.

The provider's Services ID in both Firebase projects is still `org.reactjs.native.example.alcohol-tracker.signin.webandroid`. It is a Services ID, not a bundle id, and backs the web and Android flow. Leave it.

## 2. Signing

Profiles come from [`scripts/ios-signing.mjs`](../scripts/ios-signing.mjs); the [`ios-signing` skill](../.claude/skills/ios-signing/SKILL.md) covers renewal.

`Kiroku_Development`, pinned by the `Debug`, `DebugDevelopment` and `DebugProduction` configs, is not minted by the script, and the committed copy predates the move. For local on-device Debug builds, create a development profile for `com.kiroku.app` in Xcode or switch those configs to automatic signing. CI doesn't build them.

## 3. Firebase and Google sign-in

| Variant | Firebase project         | `GOOGLE_APP_ID`                             | Bundle id              |
| ------- | ------------------------ | ------------------------------------------- | ---------------------- |
| prod    | `alcohol-tracker-db`     | `1:665512857657:ios:0f12781cf0885f4fb4fde8` | `com.kiroku.app`       |
| dev     | `dev-alcohol-tracker-db` | `1:806896865950:ios:3e6a198144a6d4cbb1618f` | `com.kiroku.app`       |
| adhoc   | `dev-alcohol-tracker-db` | `1:806896865950:ios:1491725d909b20a8b1618f` | `com.kiroku.app.adhoc` |

The plists are in `ios/config/`. Firebase can't rename an iOS app's bundle id, so a new id means a new app entry, with its own OAuth client. Don't hand-edit `BUNDLE_ID` in a plist: it misroutes at runtime. Download a fresh one (`firebase apps:sdkconfig IOS <appId> --project <project> -o <temp file>`; it refuses to overwrite).

Traps when a plist or app entry changes. Each fails with no build error:

- **`CFBundleURLSchemes`** in `ios/kiroku/Info.plist` holds each plist's `REVERSED_CLIENT_ID`. Run `bun run sync-ios-url-schemes` (a test checks for drift).
- **`GOOGLE_IOS_CLIENT_ID`** is not read from the plist. It comes from the env files, so from the GitHub secrets `PRODUCTION_ENV_FILE` (prod plist), `ADHOC_ENV_FILE` (adhoc) and `DEV_ENV_FILE` (dev). It must equal that plist's `CLIENT_ID`, or Google sign-in fails on the first tap. Nothing in the repo can check it, so try sign-in on a device.
- **APNs.** An auth key (`.p8`) covers every app in the project; an APNs certificate would have to be uploaded per app.
- **Apple sign-in** works only for bundle ids registered as iOS apps in the Firebase project.
- **App Check**, if ever enforced, is registered per app, and a new entry fails closed.

## 4. The App Store Connect record

The app is `6670502234`, named `Kiroku`. App Store names are unique per account, so a second record can't take the name while another holds it; `asc.mjs clone-listing` never writes it.

If a record ever has to be rebuilt, `scripts/asc.mjs` has `clone-listing`, `clone-pricing`, `clone-testflight`, `age-rating` and `preflight`. Read the target's state when you act: the portal is also edited by hand. What the scripts don't cover, or gets in the way:

- **A new record ticks Apple Silicon Mac and Apple Vision Pro availability.** Kiroku has both off (it is tested on neither), and `preflight` doesn't look.
- **App Privacy labels** have no API: see [`APP_PRIVACY_LABELS.md`](./APP_PRIVACY_LABELS.md).
- **An Apple Watch screenshot is required**, one display size only: see [`SCREENSHOTS.md`](./SCREENSHOTS.md).
- **The listing has two writers.** `clone-listing` copies from a record, and fastlane's `deliver` (lanes `production` and `upload_metadata`) pushes [`fastlane/metadata`](../fastlane/metadata), name and age rating included. The last run wins without a warning. The repo is the source, so run `deliver` after a clone.
- **Age rating answers** live in both the portal (`asc.mjs age-rating --set`) and `fastlane/metadata/rating_config.json`. Change them together.
- **`clone-testflight --with-testers`** emails an invitation to everyone it adds to an external group.

## 5. In-app purchases

**A product id can't be reused on a second record while another record holds it.** Creating the old record's ids on the new one failed with HTTP 409 `ENTITY_ERROR.ATTRIBUTE.INVALID.DUPLICATE`. Whether deleting them on the old record would free them is untested. That is why the tips are `kiroku.tipjar.small_beer`, `.pint` and `.round`, tied to no bundle id or store. `CONST.TIPS.PRODUCT_IDS` and the `TIPS` table in `scripts/asc-tips.mjs` must match. `asc-tips.mjs setup` has no dry run and ids can't be un-created; see [`TIP_JAR.md`](./TIP_JAR.md).

**No tip purchase has been tested end to end.** Until a sandbox purchase from a TestFlight build shows up in RevenueCat, treat the tip jar as untested.

RevenueCat, set up by [`scripts/revenuecat.mjs`](../scripts/revenuecat.mjs):

- Project `Kiroku` (`projffba63d2`), iOS app `Kiroku (App Store)` (`appf2441ce74a`) with bundle id `com.kiroku.app`.
- The public SDK key belongs to the RevenueCat app, not to the bundle id.
- The API can change an app's bundle id (`set-bundle-id`), though RevenueCat's community answers say it can't be done. That was safe before there was an iOS release; for an app with purchases, make a new app instead.
- The `supporter_monthly` and `supporter_annual` iOS subscriptions belong to the old record and don't resolve under the new id. Recreate them when the supporter tier ships.

## External TestFlight is deliberately absent

The release path has no external TestFlight step: staging builds go to the internal group, and everyone else installs from the App Store. An external round would have meant a Beta App Review, an invite email that can't be unsent, and asking the same people to switch apps twice. The 200 external testers of the old record were not carried over, on purpose.
