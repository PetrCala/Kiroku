# App Store submission kit

Where the App Store listing texts and answers live, and what they rest on.

**The most important rule:** frame Kiroku consistently as an alcohol-**tracking / self-awareness / harm-reduction** tool. NEVER as something that encourages, gamifies, or celebrates drinking. This is the biggest concept-rejection risk (App Review Guideline 1.4.3: apps encouraging excessive consumption of alcohol are rejected).

---

## 0. Where it lives

| What                       | Source of truth                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Listing copy, URLs         | `fastlane/metadata/` (edit the files, not App Store Connect)                                                 |
| Age rating                 | `fastlane/metadata/rating_config.json` (§3)                                                                  |
| App Review notes           | `KIROKU_REVIEW_NOTES` in `fastlane/Fastfile`                                                                 |
| Reviewer sign-in, contact  | `APPLE_DEMO_EMAIL`, `APPLE_DEMO_PASSWORD`, `APPLE_CONTACT_EMAIL`, `APPLE_CONTACT_PHONE` (GitHub secrets)     |
| App Privacy labels         | [`APP_PRIVACY_LABELS.md`](../contributingGuides/APP_PRIVACY_LABELS.md), entered by hand: there's no API (§2) |
| Screenshots                | [`SCREENSHOTS.md`](../contributingGuides/SCREENSHOTS.md)                                                     |
| Google Play's declarations | [`PLAY_APP_CONTENT.md`](../contributingGuides/PLAY_APP_CONTENT.md)                                           |

```bash
# Push listing copy, age rating and App Review info to the editable ASC draft
# without submitting. Overwrites the draft each time.
bundle exec fastlane ios upload_metadata
```

`APPLE_REVIEW_VIDEO_URL` is optional and puts the screen-recording link into the review notes. Never hardcode any of these values: the repo is public.

Traps:

- The Czech metadata folder is `cs`, not `cs-CZ` or `cs_cz`. Screenshots (Snapfile) do use `cs-CZ`.
- The Description field can't contain emoji. Apple rejects it.
- `rating_config.json` uses Apple's newer questionnaire schema (camelCase, enums).
- The App Review contact phone must be in `+CC …` form.
- The `production` lane never auto-releases (`automatic_release: false`): an approved build waits as Pending Developer Release.
- The subtitle is empty on purpose, in both languages.
- Screenshot captions never celebrate how much anybody drinks.

---

## 2. App Privacy evidence

What's entered in App Store Connect, with the purposes, is in [`APP_PRIVACY_LABELS.md`](../contributingGuides/APP_PRIVACY_LABELS.md). The tables here say which code each type rests on. Kiroku does no cross-app tracking and runs no third-party ad SDKs, so every type is **Tracking: No**.

### Data types to declare as COLLECTED

| ASC data type                              | Linked to identity? | Tracking? | Purpose                                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------ | ------------------- | --------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Email Address** (Contact Info)           | Yes                 | No        | App Functionality (account auth)         | `src/libs/actions/User.ts` email/password + OAuth sign-in (`signInWithEmailAndPassword`, `createUserWithEmailAndPassword`)                                                                                                                                                                                                                                                              |
| **Name** (Contact Info)                    | Yes                 | No        | App Functionality                        | Profile `first_name`, `last_name`, `display_name` — `src/types/onyx/UserData.ts:18-39`                                                                                                                                                                                                                                                                                                  |
| **Precise Location** (Location)            | Yes                 | No        | App Functionality                        | Opt-in per-drink GPS tagging during live sessions (off by default). `src/libs/getCurrentLocation.ts`, `src/libs/actions/SessionLocations.ts` (`captureForTimestamp` → Firebase `user_session_locations/{uid}/...`), wired in `src/components/DrinkTypesView.tsx`, gated by pref `track_location_during_sessions` + `NSLocationWhenInUseUsageDescription`                                |
| **Coarse Location** (Location)             | Yes                 | No        | App Functionality                        | **Only once `NEARBY_FRIENDS` goes on** (off in every build today). A square about 800 m wide, sent every 5 minutes while a session runs and the app is open, matched for 30 minutes, kept up to 3 hours and deleted with the session. Opt-in, one device, friend by friend. `src/libs/Nearby/getNearbyCell.ts`, `src/libs/actions/Nearby.ts`, [`docs/nearby-join.md`](./nearby-join.md) |
| **Photos** (User Content)                  | Yes                 | No        | App Functionality (profile picture)      | `src/components/ProfilePhoto/index.tsx`, `src/libs/actions/Image.ts` (`uploadImage` -> kiroku-api image pipeline)                                                                                                                                                                                                                                                                       |
| **User ID** (Identifiers)                  | Yes                 | No        | App Functionality                        | Firebase UID, keys all DB records                                                                                                                                                                                                                                                                                                                                                       |
| **Device ID** (Identifiers)                | Yes                 | No        | App Functionality (push notif targeting) | `src/libs/actions/Device/index.ts`, `generateDeviceID/index.ios.ts` (`DeviceInfo.getUniqueId()`); sent with push opt-in `src/libs/actions/PushNotification.ts`                                                                                                                                                                                                                          |
| **Purchase History** (Purchases)           | Yes                 | No        | App Functionality (subscription)         | RevenueCat: `src/libs/actions/Subscriptions.ts` (`Purchases.logIn(userId)`, entitlement/tier/expiry); `CONFIG.REVENUECAT`                                                                                                                                                                                                                                                               |
| **Health** (Health & Fitness) ⚠️           | Yes                 | No        | App Functionality                        | Drinking session data: timestamps, drink counts, units, notes, blackout flag — `src/types/onyx/DrinkingSession.ts`, `src/libs/actions/DrinkingSession.ts`. No exact "alcohol" bucket; "Health" is the closest fit ("Other Data" is the alternative).                                                                                                                                    |
| **Other User Content** (notes, friends)    | Yes                 | No        | App Functionality                        | Session notes; social graph: friends, friend requests, nicknames — `src/types/onyx/FriendRequestList.ts`                                                                                                                                                                                                                                                                                |
| **Product Interaction / Other Usage Data** | Yes                 | No        | App Functionality                        | Preferences (theme, locale, units, first day of week), onboarding progress, last-online status                                                                                                                                                                                                                                                                                          |

### Diagnostics

| ASC data type                      | Linked? | Tracking? | Purpose                       | Evidence                                                                                                                                                                |
| ---------------------------------- | ------- | --------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Crash Data** (Diagnostics)       | Yes     | No        | App Functionality (stability) | Firebase Crashlytics — `src/setup/platformSetup/index.native.ts`, `src/libs/setCrashlyticsUserId/index.native.ts` (`setUserId`)                                         |
| **Performance Data** (Diagnostics) | Yes     | No        | App Functionality (stability) | Firebase Performance Monitoring — `src/libs/setCrashReportingCollectionEnabled/index.native.ts` (`getPerformance().dataCollectionEnabled`), gated alongside Crashlytics |

Crashlytics and Performance Monitoring are gated behind `CONFIG.SEND_CRASH_REPORTS` and a switch in Settings > Privacy. The production build needs `SEND_CRASH_REPORTS=true`, so that the declaration matches what ships. Both are linked to the account via `setUserId`.

Diagnostics include a short event trail (request names, status codes, reconnect reasons; fixed values only, `src/libs/Trail.ts`), sent with a crash or non-fatal report, including the one recorded when a user files a bug report.

Crash data tied to an account ID is personal data under the GDPR, so kiroku.cz/privacy has to name crash collection, the processor (Google, Firebase) and the lawful basis.

### Open items

- Profile photos are in Firebase Storage. Check who can read a photo's URL, and that kiroku.cz/privacy says so.
- **Nearby friends** (`NEARBY_FRIENDS`, off): before a store build ships with it on, by hand:
  - App Store Connect, App Privacy: add Coarse Location (row above).
  - Play Console, Data safety: check that Approximate location still reads collected, optional, app functionality, not processed ephemerally.
  - Play Console, precise location declaration: due by 27 January 2027 for every app that asks for precise location, with or without this feature.
  - kiroku.cz/privacy: a paragraph on what is sent, who learns what from it, and for how long it's kept.
  - Review notes in both stores: how to see it with two accounts, that it's off by default, and that only people with a session already running get anything.

---

## 3. Age rating

The answers are in `fastlane/metadata/rating_config.json`. Alcohol references are **Frequent/Intense**: logging drinks is the app's purpose, and a lower answer risks an under-rating rejection. If App Store Connect asks whether the app encourages the consumption of alcohol, the answer is **No**.

- **Medical or treatment information: None**, because Kiroku gives no medical advice.
- **Unrestricted web access: No**, because the in-app web views only load fixed pages.
- **User-generated content: Yes**, because friends see each other's names, photos and captions.
- `socialMedia` is `false`: there's no public feed and no comments, chat or messaging.
- `healthOrWellnessTopics` is `false`. It doesn't change the alcohol rating. Open: revisit it, given that Kiroku is health-adjacent.

---

## 5. Reviewer demo account

It lives on the **production** Firebase project, the one the store build points at. Keep it seeded for as long as the app is listed, because every review reuses it. To set it up: a dedicated email address, onboarding finished, sessions logged through the app (at least one with a note), and a second account added as a friend with sessions of its own. The review notes promise months of logged sessions and a few friends. Before a submission, sign in with it on a clean device and check that the calendar, the statistics and the friends are there.
