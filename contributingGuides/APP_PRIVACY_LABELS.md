# App Privacy labels: the transcript

App Store Connect's App Privacy questionnaire (the "nutrition label") is the one
part of the store record that **no API can read or write**. Both candidate
endpoints 404, re-verified 8 September 2026 against a live token:

```
GET /v1/appDataUsages                  -> 404 PATH_ERROR  "The resource 'v1/appDataUsages' does not exist"
GET /v1/apps/<id>/appDataUsages        -> 404 PATH_ERROR  "The relationship 'appDataUsages' does not exist"
GET /v1/apps/<id>/appPrivacyDetails    -> 404 PATH_ERROR  "The relationship 'appPrivacyDetails' does not exist"
```

So `scripts/asc.mjs clone-listing` cannot carry it across, the answers exist only
inside the web UI, and a record that loses them has to be re-answered from
memory. This file is that memory.

It records what record `6670502234` ("Kiroku") answers, published on 8 September
2026 and checked against the table below row for row. The answers were copied
from the retired record `6466886157` ("Kiroku Legacy") without corrections. See
"Where this disagrees with the code" below for the parts worth revisiting as a
separate decision.

## Privacy Policy

Entered under App Privacy > Privacy Policy, per locale. Only `English (U.S.)`
carries a value.

| Field                    | Value                           |
| ------------------------ | ------------------------------- |
| Privacy Policy URL       | `https://www.kiroku.cz/privacy` |
| User Privacy Choices URL | empty (the field is optional)   |

`scripts/asc.mjs clone-listing` copies this URL, as part of the app info
localizations.

## The shape of the questionnaire

ASC asks, in this order:

1. **Data Types.** One screen of checkboxes grouped by category. Tick every type
   the app collects. Thirteen are ticked here.
2. Then, **for each ticked type**, three questions:
   - **Data Use.** Which purposes? Choose from Third-Party Advertising,
     Developer's Advertising or Marketing, Analytics, Product Personalization,
     App Functionality, Other Purposes.
   - **Data Linkage.** Is it linked to the user's identity? Yes / No.
   - **Tracking.** Is it used for tracking purposes? Yes / No.

Every one of the thirteen answers **Linked: Yes** and **Tracking: No**, so the
only value that varies between types is the purpose set.

## The thirteen data types

Purposes are listed exactly as the ASC summary renders them. The order within a
row is ASC's display order and carries no meaning; tick the boxes in any order.

| #   | Category         | Data type           | Purposes                                              | Linked | Tracking |
| --- | ---------------- | ------------------- | ----------------------------------------------------- | ------ | -------- |
| 1   | Contact Info     | Name                | Analytics, Product Personalization, App Functionality | Yes    | No       |
| 2   | Contact Info     | Email Address       | Analytics, Product Personalization, App Functionality | Yes    | No       |
| 3   | Health & Fitness | Health              | App Functionality                                     | Yes    | No       |
| 4   | Location         | Precise Location    | App Functionality                                     | Yes    | No       |
| 5   | User Content     | Photos or Videos    | App Functionality                                     | Yes    | No       |
| 6   | User Content     | Other User Content  | Product Personalization, App Functionality, Analytics | Yes    | No       |
| 7   | Identifiers      | User ID             | App Functionality                                     | Yes    | No       |
| 8   | Identifiers      | Device ID           | App Functionality                                     | Yes    | No       |
| 9   | Purchases        | Purchase History    | App Functionality                                     | Yes    | No       |
| 10  | Usage Data       | Product Interaction | App Functionality                                     | Yes    | No       |
| 11  | Diagnostics      | Crash Data          | Analytics, App Functionality                          | Yes    | No       |
| 12  | Diagnostics      | Performance Data    | Analytics, Product Personalization, App Functionality | Yes    | No       |
| 13  | Other Data       | Other Data Types    | Product Personalization, App Functionality, Analytics | Yes    | No       |

Collapsed to the three distinct purpose sets, which is the faster way to enter
them:

- **App Functionality only** (7 types): Health, Precise Location, Photos or
  Videos, User ID, Device ID, Purchase History, Product Interaction.
- **Analytics + Product Personalization + App Functionality** (4 types): Name,
  Email Address, Other User Content, Performance Data. Other User Content and
  Other Data Types are the same set, rendered in a different order.
- **Analytics + App Functionality** (1 type): Crash Data.

Plus Other Data Types, which shares the three-purpose set above.

Nothing is declared under **Third-Party Advertising**, **Developer's Advertising
or Marketing** or **Other Purposes**, and no data type is marked as **not**
linked to identity.

### How the Tracking answer was established

The App Privacy summary page doesn't print the per-type Tracking answer, so read
it structurally:

- The Product Page Preview renders only a "Data Linked to You" group. ASC renders
  a separate "Data Used to Track You" group whenever any type answers Tracking:
  Yes.
- The app can't answer Yes. Declaring tracking obliges it to run the App Tracking
  Transparency prompt, and `NSUserTrackingUsageDescription` appears nowhere in
  `ios/`. There is no ad SDK, no IDFA access, and no attribution SDK in
  `package.json`. The third-party SDKs that do ship (Firebase Crashlytics,
  Firebase Performance, RevenueCat, Pusher) are all first-party-purpose.

## Where this disagrees with the code

Recorded so the next reader doesn't mistake the record for endorsement.
**Don't act on any of this while rebuilding the label.** Enter the answers above,
and take these up on their own.

- **"Analytics" is claimed six times over, and no analytics SDK ships.**
  `@react-native-firebase/analytics` is not a dependency. Crashlytics and
  Performance are, and Apple does treat crash and performance reporting as
  Analytics, so Crash Data and Performance Data are fair. Name, Email Address,
  Other User Content and Other Data Types claiming Analytics look like
  over-declaration.
- **"Product Personalization" is claimed five times.** Kiroku personalises
  nothing beyond rendering the user's own data back to them, which is App
  Functionality.
- **Over-declaring is the safe direction.** A label that claims more than the app
  does is not a review failure; a label that claims less is. That is why it has
  been left alone, not proof that it's right.
- **Health is the closest fit, not an exact one.** Drinking session data
  (timestamps, drink counts, units, notes, the blackout flag) has no dedicated
  Apple bucket. Health and Other Data Types are both defensible and the record
  declares both.
- **Precise Location is opt-in and off by default**
  (`track_location_during_sessions`), which the label has no way to express.
  Declaring it is correct regardless: the capability exists in the binary.

## To add before nearby friends goes on

`NEARBY_FRIENDS` is off in every build. With it on, a phone sends a square of
the map about 800 m wide every five minutes while a session is running
([`docs/nearby-join.md`](../docs/nearby-join.md)). Apple calls that Coarse
Location: it's less exact than three decimal places.

Before a store build ships with the flag on, add a fourteenth type by hand in
App Store Connect:

| Category | Data type       | Purposes          | Linked | Tracking |
| -------- | --------------- | ----------------- | ------ | -------- |
| Location | Coarse Location | App Functionality | Yes    | No       |

`ios/kiroku/PrivacyInfo.xcprivacy` declares it already, with the same answers.
Precise Location stays as it is: drinks are still tagged with an exact place for
those who turn that on.

## Rebuilding it

App Store Connect > Kiroku > App Privacy, then work the table above.

`Publish` is the button that makes it live, and it is the only irreversible step
here. Everything before it is a draft that can be edited freely.

Two things that are **not** part of this and are easy to conflate:

- The **age rating** questionnaire is a different screen. It is readable and
  writable through `/v1/ageRatingDeclarations`, unlike this.
- The **privacy policy URL** is copied by `clone-listing`. Only the data-type
  answers are manual.
