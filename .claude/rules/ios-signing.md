---
paths:
  - 'ios/*.gpg'
  - 'scripts/ios-signing.mjs'
  - 'fastlane/Fastfile'
  - '.github/workflows/platformDeploy.yml'
  - '.github/workflows/testBuild.yml'
---

# iOS Code Signing

The Apple Distribution certificate and provisioning profiles (GPG-encrypted in `ios/`) expire ~yearly and break the deploy. To renew, use the `ios-signing` skill, or run `node scripts/ios-signing.mjs check --deep`, then `renew --yes`, merge the PR, and `finalize --yes`. See [`.claude/skills/ios-signing`](../skills/ios-signing/SKILL.md).
