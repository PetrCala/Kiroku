fastlane documentation
----

# Installation

Make sure you have the latest version of the Xcode command line tools installed:

```sh
xcode-select --install
```

For _fastlane_ installation instructions, see [Installing _fastlane_](https://docs.fastlane.tools/#installing-fastlane)

# Available Actions

## Android

### android build

```sh
[bundle exec] fastlane android build
```

Generate a new local APK

### android build_android

```sh
[bundle exec] fastlane android build_android
```

Build Android APK for testing (no upload)

### android upload_android_to_s3

```sh
[bundle exec] fastlane android upload_android_to_s3
```

Upload built Android APK to S3 (requires fresh AWS credentials)

### android build_internal

```sh
[bundle exec] fastlane android build_internal
```

Build app for testing

### android build_beta

```sh
[bundle exec] fastlane android build_beta
```

Build Android app bundle for Google Play (no upload)

### android upload_beta_to_play_store

```sh
[bundle exec] fastlane android upload_beta_to_play_store
```

Upload the built Android app bundle to Google Play

### android beta

```sh
[bundle exec] fastlane android beta
```

Build and upload app to Google Play

### android screenshots

```sh
[bundle exec] fastlane android screenshots
```

Capture Play Store screenshots on phone + tablet across locales

### android production

```sh
[bundle exec] fastlane android production
```

Deploy app to Google Play open beta

----


## iOS

### ios build

```sh
[bundle exec] fastlane ios build
```

Generate a local iOS production build

### ios build_internal

```sh
[bundle exec] fastlane ios build_internal
```

Build app for testing

### ios seed_compile_cache

```sh
[bundle exec] fastlane ios seed_compile_cache
```

Compile the ad hoc app unsigned, only to fill the compile cache (seedIosCompileCache.yml)

### ios build_beta

```sh
[bundle exec] fastlane ios build_beta
```

Build the app for TestFlight (no upload)

### ios upload_beta_to_testflight

```sh
[bundle exec] fastlane ios upload_beta_to_testflight
```

Upload the built app to TestFlight and its dSYMs to Crashlytics

### ios beta

```sh
[bundle exec] fastlane ios beta
```

Build and upload app to TestFlight

### ios production

```sh
[bundle exec] fastlane ios production
```

Move app to App Store Review

### ios screenshots

```sh
[bundle exec] fastlane ios screenshots
```

Capture App Store screenshots across the device + locale matrix

### ios upload_metadata

```sh
[bundle exec] fastlane ios upload_metadata
```

Push App Store listing metadata to the editable ASC draft WITHOUT submitting for review

----

This README.md is auto-generated and will be re-generated every time [_fastlane_](https://fastlane.tools) is run.

More information about _fastlane_ can be found on [fastlane.tools](https://fastlane.tools).

The documentation of _fastlane_ can be found on [docs.fastlane.tools](https://docs.fastlane.tools).
