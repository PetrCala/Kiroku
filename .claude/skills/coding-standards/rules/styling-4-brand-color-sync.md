---
ruleId: STYLING-4
title: Brand color edits go through the sync script
---

## [STYLING-4] Brand color edits go through the sync script

### Reasoning

Two brand colors are also hard-coded outside the TS theme, because each platform needs its own format. Their source is [`src/styles/theme/colors.ts`](../../../../src/styles/theme/colors.ts), and `npm run sync-brand-colors` converts and writes them. Hand-editing a target risks drift between the boot splash, app icons, and runtime theme.

| Token (in `colors.ts`)       | Targets the script writes                                                                                                                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yellowStrong` (boot splash) | `android/app/src/main/res/values/colors.xml` (`bootsplash_background`), `ios/kiroku/BootSplash.storyboard` (root view `backgroundColor`), `web/index.html` (`theme-color` meta and `#splash` background) |
| `brandIconBg` (app icons)    | `android/app/src/main/res/values/ic_launcher_background.xml`, `scripts/generate-icons.mjs` (`ICON_BG`)                                                                                                   |

### Incorrect

```diff
# ios/kiroku/BootSplash.storyboard
- <color key="backgroundColor" red="0.96078431" green="0.76862745" blue="0" alpha="1" ...
+ <color key="backgroundColor" red="0.8" green="0.5" blue="0.3" alpha="1" ...
```

```diff
# scripts/generate-icons.mjs
- const ICON_BG = '#FFFFFF';
+ const ICON_BG = '#CC8744';
```

These edits are isolated. `colors.ts` and the other targets keep the old color, so the launch flashes one color before settling on another.

### Correct

```diff
# src/styles/theme/colors.ts
- yellowStrong: '#F5C400',
+ yellowStrong: '#CC8744',
```

```bash
npm run sync-brand-colors
```

After the sync, run `npm run generate-icons` to regenerate the PNGs that bake a brand color into opaque surfaces. `npm run sync-brand-colors -- --check` exits non-zero if any target is stale.

---

### Review Metadata

Flag ONLY when ALL of these are true:

- A PR changes a brand color in one of the five targets above
- The same PR does NOT change that target's token (`yellowStrong` or `brandIconBg`) in `src/styles/theme/colors.ts`

**DO NOT flag if:**

- The PR is updating an unrelated color in the same file (e.g. `accent` or `dark` in `colors.xml`, the `BootSplashLogo` image reference in the storyboard, an unrelated constant in `generate-icons.mjs`)
- The PR is a result of running `npm run sync-brand-colors`: those edits are expected to land alongside the token change

**Search Patterns** (hints for reviewers):

- Changes to `bootsplash_background` in `colors.xml`
- Changes to `ic_launcher_background` color value
- Changes to `backgroundColor` `red/green/blue` floats in `BootSplash.storyboard`
- Changes to `const ICON_BG` in `scripts/generate-icons.mjs`
- Changes to `theme-color` or `#splash` in `web/index.html`
