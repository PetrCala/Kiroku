import {execSync} from 'child_process';
import {promises as fs} from 'fs';
import path from 'path';
import type {SemVer} from 'semver';
import {
  major as getMajorVersion,
  minor as getMinorVersion,
  patch as getPatchVersion,
  prerelease as getBuildVersion,
} from 'semver';

// Filepath constants
const BUILD_GRADLE_PATH =
  process.env.NODE_ENV === 'test'
    ? path.resolve(__dirname, '../../android/app/build.gradle')
    : './android/app/build.gradle';
const PLIST_PATH = './ios/kiroku/Info.plist';
const PLIST_PATH_TEST = './ios/kirokuTests/Info.plist';
// The embedded Apple Watch app must carry the exact same CFBundleShortVersionString
// and CFBundleVersion as its containing iOS app, or App Store Connect rejects the
// upload with a "CFBundleVersion Mismatch" (409) validation error.
const PLIST_PATH_WATCH = './ios/Kiroku Watch App/Kiroku-Watch-App-Info.plist';
// Same rule for the Live Activity widget extension (Sessions v2 W4): an
// embedded extension whose version does not match the containing app is
// rejected on upload.
const PLIST_PATH_LIVE_ACTIVITY = './ios/KirokuLiveActivity/Info.plist';
// And for the watch's own WidgetKit extension, embedded in the watch app.
const PLIST_PATH_WATCH_WIDGETS = './ios/KirokuWatchWidgets/Info.plist';

/**
 * Pad a number to be two digits (with leading zeros if necessary).
 */
function padToTwoDigits(value: number): string {
  if (value >= 10) {
    return value.toString();
  }
  return `0${value.toString()}`;
}

/**
 * Generate the 10-digit versionCode for android.
 * This version code allocates two digits each for PREFIX, MAJOR, MINOR, PATCH, and BUILD versions.
 * As a result, our max version is 99.99.99-99.
 */
function generateAndroidVersionCode(npmVersion: string | SemVer): string {
  // All Android versions will be prefixed with '10' due to previous versioning
  const prefix = '10';
  return ''.concat(
    prefix,
    padToTwoDigits(getMajorVersion(npmVersion) ?? 0),
    padToTwoDigits(getMinorVersion(npmVersion) ?? 0),
    padToTwoDigits(getPatchVersion(npmVersion) ?? 0),
    padToTwoDigits(Number(getBuildVersion(npmVersion)) ?? 0),
  );
}

/**
 * Update the Android app versionName and versionCode.
 */
function updateAndroidVersion(
  versionName: string,
  versionCode: string,
): Promise<void> {
  // console.log('Updating android:', `versionName: ${versionName}`, `versionCode: ${versionCode}`);
  return fs
    .readFile(BUILD_GRADLE_PATH, {encoding: 'utf8'})
    .then(content => {
      let updatedContent = content
        .toString()
        .replace(/versionName "([0-9.-]*)"/, `versionName "${versionName}"`);
      return (updatedContent = updatedContent.replace(
        /versionCode ([0-9]*)/,
        `versionCode ${versionCode}`,
      ));
    })
    .then(updatedContent =>
      fs.writeFile(BUILD_GRADLE_PATH, updatedContent, {encoding: 'utf8'}),
    );
}

/**
 * Update the iOS app version.
 * Updates the CFBundleShortVersionString and the CFBundleVersion.
 */
function updateiOSVersion(version: string): string {
  const shortVersion = version.split('-')[0];
  const cfVersion = version.includes('-')
    ? version.replace('-', '.')
    : `${version}.0`;
  // console.log('Updating iOS', `CFBundleShortVersionString: ${shortVersion}`, `CFBundleVersion: ${cfVersion}`);

  // Update Plists
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${shortVersion}" ${PLIST_PATH}`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${shortVersion}" ${PLIST_PATH_TEST}`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${cfVersion}" ${PLIST_PATH}`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${cfVersion}" ${PLIST_PATH_TEST}`,
  );
  // Single-quote the watch plist path because it contains spaces.
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${shortVersion}" '${PLIST_PATH_WATCH}'`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${cfVersion}" '${PLIST_PATH_WATCH}'`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${shortVersion}" ${PLIST_PATH_LIVE_ACTIVITY}`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${cfVersion}" ${PLIST_PATH_LIVE_ACTIVITY}`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${shortVersion}" ${PLIST_PATH_WATCH_WIDGETS}`,
  );
  execSync(
    `/usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${cfVersion}" ${PLIST_PATH_WATCH_WIDGETS}`,
  );

  // Return the cfVersion so we can set the NEW_IOS_VERSION in ios.yml
  return cfVersion;
}

export {
  updateiOSVersion,
  updateAndroidVersion,
  generateAndroidVersionCode,
  BUILD_GRADLE_PATH,
  PLIST_PATH,
  PLIST_PATH_TEST,
  PLIST_PATH_WATCH,
  PLIST_PATH_LIVE_ACTIVITY,
  PLIST_PATH_WATCH_WIDGETS,
};
