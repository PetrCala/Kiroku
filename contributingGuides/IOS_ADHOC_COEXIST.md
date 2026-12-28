# The iOS ad hoc build installs next to the App Store one

To iOS the bundle id is the app, so the ad hoc IPA has its own: `com.kiroku.app.adhoc`, as Android's `adhoc` flavor does with `applicationIdSuffix ".adhoc"`. The embedded watch app and Live Activity follow it (`com.kiroku.app.adhoc.watchkitapp`, `com.kiroku.app.adhoc.LiveActivity`). The other ids are in [`BUNDLE_ID_MIGRATION.md`](./BUNDLE_ID_MIGRATION.md).

The ad hoc build is labelled `Kiroku AdHoc`, has the `AppIconAdHoc` icon, and uses its own iOS app in the dev Firebase project (`ios/config/GoogleService-Info.adhoc.plist`).

## Traps

- **The home screen name is the `KIROKU_DISPLAY_NAME` build setting**, expanded into `CFBundleDisplayName` in `Info.plist`. `INFOPLIST_KEY_CFBundleDisplayName` would be ignored: the `kiroku` target ships a real `Info.plist` and doesn't set `GENERATE_INFOPLIST_FILE`.
- **`DebugAdHoc` signs automatically**, because `Kiroku_Development` is shared by the other debug configs and can't be pointed at `.adhoc`. `ReleaseAdHoc` (what CI archives) signs manually with `Kiroku_AdHoc`.
- **A missing ad hoc plist doesn't fail the build.** The copy phase falls back to the dev plist, and Google sign-in then breaks.
- **Google sign-in needs both** the ad hoc app's reversed client id in `CFBundleURLSchemes` and its client id as `GOOGLE_IOS_CLIENT_ID` in `ADHOC_ENV_FILE`.
- **"Integrity could not be verified" on install** means the device's UDID isn't in the ad hoc profiles.

## A new test device

An ad hoc profile lists the devices it may run on, so a new one means new profiles.

1. Register the UDID (and a watch's, if it has one) in the Apple developer portal under Devices, team `L357YP9W28`.
2. Mint the profiles again. Each command is a dry run without `--yes` and needs `LARGE_SECRET_PASSPHRASE`:

   ```bash
   node scripts/ios-signing.mjs adhoc-setup --yes         # Kiroku_AdHoc
   node scripts/ios-signing.mjs watch-setup --yes         # watch profiles
   node scripts/ios-signing.mjs liveactivity-setup --yes  # Live Activity profiles
   ```

3. Commit the changed `ios/*.mobileprovision.gpg` and make a new test build.

## A new ad hoc bundle id

1. `node scripts/ios-signing.mjs adhoc-setup --yes` creates the App ID with its capabilities and the `Kiroku_AdHoc` profile. If the App Store Connect key lacks the Admin role, create the App ID by hand in the portal (Push Notifications, Sign in with Apple, Associated Domains) and run it again. The watch and Live Activity ids need `watch-setup` and `liveactivity-setup` too.
2. Register an iOS app for the id in the `dev-alcohol-tracker-db` Firebase project and replace the ad hoc plist. That also makes Firebase accept the id as an Apple sign-in audience.
3. `bun run sync-ios-url-schemes`, then update `GOOGLE_IOS_CLIENT_ID` in `ADHOC_ENV_FILE`.
4. Change the id in the Xcode project and in `export_options` in `fastlane/Fastfile`.
