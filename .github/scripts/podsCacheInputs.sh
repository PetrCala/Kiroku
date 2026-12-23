#!/bin/bash
# Prints everything `pod install` reads, for the key of the Pods cache. A hit on that key skips
# `pod install`, so a file missing here means that a change to it never reaches the app.
#
# setupNode and lookUpNativeCaches both run this, on macOS and on Linux, and have to get the same
# text. So it prints the hashes git has for the committed files, which no build step changes.
set -euo pipefail

cd "$(dirname "$0")/../.."

git ls-files --stage -- \
  ios/Podfile \
  ios/Podfile.lock \
  ios/kiroku.xcodeproj/project.pbxproj \
  Gemfile.lock \
  firebase.json \
  react-native.config.js \
  rock.config.mjs \
  modules \
  patches

# Without the app version, which every release changes.
jq '{expo, codegenConfig}' package.json
jq 'del(.version, .packages[""].version)' package-lock.json
