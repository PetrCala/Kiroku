# What's new

After a big release the app says once what changed: a whole screen over Home, with one sentence and the list of changes. Every release's notes stay on a page in Settings > About.

**State:** built, and switched off. What's left is turning it on (§10, piece 7). It replaces the sketch in [#92](https://github.com/PetrCala/Kiroku/issues/92); what changed since is in §11. Petr's answers are marked as his, and every other choice is a proposal that stands unless he changes it (§12).

---

## 1. Decisions

| #   | Decision                        | Choice                                                                                                                        |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| W1  | How people meet a big release   | **A screen that opens by itself over Home, once.**                                                                            |
| W2  | Which releases                  | **Only big ones.** A release is marked as big when its store notes are written. Expect a few a year.                          |
| W3  | The look                        | **A whole screen** that looks like the feed's one-time screen: a picture, "New in 1.0.6", one sentence, every line, Continue. |
| W4  | The picture                     | **Optional.** A big release can ship on text alone.                                                                           |
| W5  | Finding it later                | **A "What's new" page in Settings > About** with every version, newest first.                                                 |
| W6  | The first version that has this | **Follows the same rule.** Its screen opens only if that release is marked as big.                                            |
| W7  | Web                             | **Same as phones.** It's remembered per account, so nobody sees one release twice.                                            |
| W8  | Skipped versions                | **One screen per update**, for the newest big release. Never a queue of them.                                                 |
| W9  | New accounts                    | **Never see the notes of the version they joined on.**                                                                        |
| W10 | Logging                         | **Stays first.** The screen gets one chance per return to the app, never while a session is live, and never after a touch.    |
| W11 | How it's remembered             | **One field in the account's preferences**: the newest version whose screen was seen.                                         |
| W12 | Any other release               | **At most one line in the bell's list**, which opens the page. A release never gets both a screen and a line.                 |
| W13 | Where the text comes from       | **One notes file per version in the app**, written together with the store notes, in the store's words, in English and Czech. |
| W14 | A feature that's switched off   | **Its line is left out.** A release whose main feature is off doesn't open until it's on.                                     |
| W15 | Pushes                          | **None.**                                                                                                                     |
| W16 | The switch                      | **A flag, `WHATS_NEW`, off until Petr turns it on.**                                                                          |

W1 to W7 are Petr's (2026-12-30), picked from finished drawings. The rest are proposals.

"Version" here always means the number without the build: 1.0.8-3 and 1.0.8-11 are both 1.0.8 (`cleanSemver`).

---

## 2. Which notes open

Each version has at most one set of notes (§5). The screen shows one set: the newest that

1. is marked as a big release,
2. is newer than the newest version this account has seen (§4),
3. isn't older than the first version that shipped with this feature,
4. has its main feature switched on, where it names one (§5.3).

The notes ship inside the build, so the app never knows of notes for a version it hasn't reached.

| Somebody                                                                 | Sees                                                                                   |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| updates from 1.0.7 to 1.0.8, a big release                               | 1.0.8's screen, once                                                                   |
| updates from 1.0.6 to 1.0.9, where 1.0.7 and 1.0.8 were big, 1.0.9 not   | 1.0.8's screen. 1.0.7 is on the page                                                   |
| updates to a release that isn't big                                      | no screen, unless they skipped a big one. Perhaps a line in the bell (§6)              |
| creates an account on 1.0.8                                              | nothing for 1.0.8. The next big release is their first                                 |
| saw 1.0.8's screen on the phone and opens the web                        | nothing                                                                                |
| reinstalls, or signs in on a second phone                                | nothing they've seen before                                                            |
| is on 1.0.8, whose main feature is still off                             | nothing yet. The screen comes when it's switched on, unless a newer one took its place |
| has an account from before this feature and updates to its first version | that version's screen, if the release is big (W6)                                      |

---

## 3. When it opens

The screen gets one chance each time the app starts or comes back to the front. It's the chance the morning recap uses ([`morning-recap.md`](./morning-recap.md), §2, and `@libs/RecapOpening`), and all of this has to hold:

1. `WHATS_NEW` is on and there are notes to open (§2).
2. The server has answered since the app came to the front (`useHasSyncedSinceCameToFront`), so the app knows what the account saw elsewhere. That also means it never opens offline.
3. Home is in front, and the person got there by opening the app, not through a link or a tapped notification.
4. No more than 5 seconds have passed (`CONST.MORNING_RECAP.SYNC_WAIT`) and nobody has touched anything.
5. No session of theirs is live.
6. Nothing else wants the screen: onboarding, the terms, an update or maintenance notice, the notices about an unverified email or a suspended account, a friend invite that waits, the question about pushes, the feed's one-time screen, any open modal or menu, and anything Home itself asks (an invite to a session or to join one, drinks that came late, the bar about last night). `useRecapRival` and `useNudgeCover` know most of these.

Three things the opener has to do itself, as the recap's does:

- The notices beside the screens (update, maintenance, unverified email, suspended account) report only through `ONYXKEYS.MODAL`, and that record can miss one that's still up. So it also asks `Modal.areAllModalsHidden`.
- Another screen than Home isn't in either hook. It asks `@libs/Navigation/frontRoute`, not `@libs/Plus/homeLook`, which knows of menus only while the plan is on. A menu reports itself in `ONYXKEYS.MODAL`, and it takes a touch or a press by a screen reader to open one (§3.1).
- `MorningRecapGuard` ends the chance for a rival only while the recap is switched on. This screen checks its rivals for itself and doesn't lean on that guard.

A missed chance costs nothing. The notes wait for the next return.

The recap's chance runs whether or not the recap is switched on (`useRecapChance`). This screen takes it with a state of its own, `opening`, from its first frame until it's fully up. Until then whatever ends the chance, except the five seconds running out, takes the screen away too. From then on the chance is over, so the recap doesn't come after it either.

Among the things that open by themselves the order is: the morning recap, then this screen, then Plus's own full-screen page ([`premium.md`](./premium.md), §4.2). The recap needs a live session and this screen needs none, so those two never meet. On a return where this screen opens the Plus page stays away, and that doesn't count against its pace.

### 3.1 It doesn't get in the way of logging

The rules are the ones the Plus page follows:

- It slides in over 300 ms. While it does, Home takes every touch. A tap then does what it always does, the screen is gone, and it doesn't count as seen. So it can't be a native modal: iOS holds all touches while one of those opens.
- What a screen reader presses counts as a touch, here and in §3, though none comes with it: TalkBack and VoiceOver go straight to the control. Our pressables report it themselves (`useNoticePress`), and `TouchArea` hears both.
- Once it's up, Continue takes no tap for 400 ms, so a tap meant for Home's plus button doesn't close it unread.
- From the tap that starts a session until Home is in front again, it doesn't render.

### 3.2 Closing

Continue, Android's back button, and Escape on the web. All three do the same: the screen slides away and Home is as it was. There's no X, because the button is always in view. A drag scrolls the list and closes nothing.

### 3.3 Seen

The screen counts as seen the moment it's fully up, not when it's closed. An app that's killed with the screen open doesn't show it again.

### 3.4 Web

The same rules. The screen is as wide as the app, which on a desktop browser is the frame. It opens on the first visit after the web got that version, unless the account saw it on a phone.

### 3.5 Screen readers

The headline is a heading, and the reader starts there, not at "New in 1.0.8" above it. The screens under it are hidden from the reader while it's up: `WhatsNewHost` hides them on Android and the web, the page itself does on iOS, and on the web the focus stays inside too. Icons and the picture are decoration and aren't read.

---

## 4. How it's remembered

One field in the account's preferences:

```ts
/** The newest version whose what's-new screen this account has seen, as "1.0.8" */
whats_new_seen_version?: string;
```

- The app writes it through `POST /v1/preferences`, as a change the user didn't make (`isUserChange: false`), when the screen is up.
- The end of onboarding writes the app's own version. That happens whatever the flag says, so an account made while the flag is off doesn't get old news on the day it's turned on.
- The server takes only `MAJOR.MINOR.PATCH`, and keeps the higher of what's stored and what came. An older phone can't lower it.
- It isn't put back when the write fails, like the other one-time marks in `preferencesFailureData`. Otherwise the screen would be back at once.
- No value means an account from before this feature. It counts as having seen everything older than `CONST.WHATS_NEW.FIRST_VERSION`, which is 1.0.8: 1.0.7 had its store notes before any of this was built.
- kiroku-api has to accept the field before an app that writes it reaches the stores. It needs no new route.

---

## 5. Content

### 5.1 The notes file

One file per version, `src/libs/WhatsNew/notes/<version>.ts`:

```ts
type ReleaseNotes = {
  /** Without the build number: "1.0.8" */
  version: string;

  /** The day the notes were written for, as "2026-12-29". The page shows it */
  date: string;

  /** A big release: the screen opens for it */
  opens: boolean;

  /** The feature the release is about. While it's off the screen doesn't open */
  flag?: FeatureFlag;

  /** A picture for the top of the screen, by name (§8.2) */
  picture?: WhatsNewPicture;

  /** One sentence */
  headline: {en: string; cs: string};

  items: Array<{
    /** A name from the short list in `src/libs/WhatsNew/icons.ts` */
    icon: WhatsNewIcon;

    /** Left out while this feature is off */
    flag?: FeatureFlag;

    text: {en: string; cs: string};
  }>;
};
```

The texts sit in the file in both languages and not in `src/languages`. They're release copy that's written once and never changes, the store notes already exist in both languages, and the bell's announcements do the same ([`notifications.md`](./notifications.md), §4.4). A language the app gets later falls back to English for old notes.

### 5.2 Limits

A unit test holds every notes file to these:

- The headline is at most 140 characters, and at most 100 where the notes open. That's four lines on the screen.
- 1 to 8 lines, each at most 110 characters, with no full stop at the end, as in the store notes.
- Both languages are there, and neither has an em dash or an en dash.
- Every icon is on the list, and every flag exists in `CONST.FEATURES`.
- Every version from `FIRST_VERSION` on that has App Store notes in `fastlane/appstore-release-notes/` has a notes file, and the other way round.

### 5.3 Features that are switched off

- A line with a `flag` is left out while that flag is off, on the screen and on the page.
- Notes with a `flag` of their own don't open while it's off, and aren't counted as seen. They open when it comes on, unless newer notes have opened since. Until then an older big release that was skipped can open in their place, which is the one way an update leads to two screens, on different days.
- The page shows such notes all the same, without the lines that are off.

**Notes say only what's on for everyone in production on the day of the release.** Something that ships dark gets a `flag`, or waits for the release that turns it on.

### 5.4 From the store notes into the app

The `release-notes` skill writes the notes file in the same pass as the store notes, from the App Store text: its opening sentence is the headline and its bullets are the lines, each with an icon. It says whether it thinks the release is big, and Petr decides. The Czech is written by hand there, as the store's Czech is.

### 5.5 The order at release time

The production deploy builds nothing. It ships the builds staging uploaded. So the notes have to be in the last staging build of that version, and today's habit of committing the store notes minutes before the checklist is closed is too late for them.

1. The notes are written, for the stores and for the app, and merged like any other change.
2. That commit's staging build finishes on every platform.
3. Testers get the screen in that build (§5.6). That's the review of the text.
4. Only then is the checklist closed.

A change to the text after that needs a new staging build, like any other fix. A version that ships with no notes file has no screen and no entry on the page; the test in §5.2 is what stops that, because it fails as soon as store notes exist without the app's.

### 5.6 Test builds

Internal builds reach testers before the stores do. A tester sees the screen there, once per account, and not again in the store build. A row in the test tools opens the screen for any version in the build without touching what's remembered. Only development builds have the test tools, so a tester on TestFlight or an ad-hoc build can't reach it.

---

## 6. The bell

One release, one place.

| Release                                       | What people get                                                                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Big                                           | The screen. No announcement                                                                                                                             |
| Not big, with something worth telling         | One announcement in the bell's list, which opens the page                                                                                               |
| Fixes only                                    | Nothing                                                                                                                                                 |
| A feature switched on for everyone in between | An announcement, as today. Where that feature's notes are marked as big and carry its `flag`, the screen comes instead (§5.3), and then there's no line |

The announcement is the one [`notifications.md`](./notifications.md) describes in §4.4, with `min_version` set to that version and `path` to the page, so nobody is sent to a page that doesn't have the entry yet. It's shown to accounts that existed when it was published and it's never a push. Petr publishes it through the admin API once the release is out. The `release-notes` skill drafts the line in both languages, for example:

> New in 1.0.7: your sessions list has a search. Tap to see everything that's new.

Where `NOTIFICATION_BELL` is off, releases that aren't big are on the page and nowhere else.

---

## 7. The page

Settings > About gets a first row, "What's new". It opens `settings/about/whats-new`.

- Versions newest first, the 12 newest. Each has its number, its date, the headline and every line whose feature is on.
- It's in the build, so it works offline.
- No pictures.
- It starts with 1.0.5, 1.0.6 and 1.0.7, taken from their store notes, so it isn't one entry long on its first day. None of them opens a screen: they're older than `FIRST_VERSION`. 1.0.7 goes without the App Store's line about the Apple Watch, which is over the limit and isn't for Android or the web.
- Reading the page doesn't change what's remembered.

---

## 8. Look

Petr picked the whole screen over a sheet on 2026-12-30, from finished drawings made with the real 1.0.6 notes in both languages, light and dark. The drawings and the reference pictures are kept outside the repo. This section is meant to be enough without them.

Sizes are in points on a 393 wide screen, and type is size/line height. Colours are theme names.

### 8.1 The screen

It looks like the feed's one-time screen (`FeedIntro`). It's put up the way the Plus page is (`PlusFullScreenAd` inside `PlusFullScreenHost`), as a view over the app, because `FeedIntro` is a native modal and this can't be one (§3.1).

| Part       | What                                                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Screen     | `appBG`, as wide as the app. The top safe area is left empty.                                                                                               |
| Picture    | Optional (§8.2). A band 238 high in `cardBG`, the first thing in the scrolling part.                                                                        |
| Text       | 20 from the sides, 20 from the top, 8 at the bottom. "New in 1.0.6" in 13/18 bold, `icon` colour. 6 under it the headline in 22/28 bold (`textHeadlineH1`). |
| Lines      | 20 under the headline, 14 apart. Icon 20 in `appColor`, 16 to its right the text in 15/20, `textSupporting`. All of them, up to eight.                      |
| Scrolling  | The picture, the text and the lines scroll together above the button. While there's more below, the last 40 fade into `appBG`. The fade takes no touches.   |
| Button     | Fixed at the bottom: 20 from the sides, 16 above it, and under it the bottom safe area or 20, whichever is more. Large, `success`, 52 high, "Continue".     |
| No picture | Where the text and lines are shorter than the room above the button they sit in the middle of it. Where they're longer they start at the top and scroll.    |
| Coming in  | Slides up over 300 ms and leaves the same way. With Reduce Motion on it appears and goes without the slide.                                                 |

### 8.2 The picture

A picture is a small component with a name, in `src/components/WhatsNew/pictures/`, and the notes ask for it by that name. It shows the feature itself, built from the app's real components with sample data, the way `FeedIntroPreview` shows the feed: on a sheet in `appBG` with a radius of 24 that starts 20 below the band's top, at 60% of its size, cut off by the band's lower edge. So it follows the theme and the language without anybody redrawing it.

- It's never a screenshot or an image file.
- Everybody in it but the person themselves is made up, as on the feed's screen. The sample nights are modest ones.
- **On a short screen the picture is left out.** It shows only where the headline and the first three lines fit under it without scrolling, clear of the 40 that fade while there's more below. On a 375 by 667 phone in Czech the 1.0.6 notes don't, so the drawing of that phone starts with the text.

The first picture, drawn for 1.0.6: the Home card of a night two people joined, with one ordinary card under it.

**1.0.6 is the worked example, not the first screen.** Its notes are the newest real ones, so the drawings and this section use them. It's older than `FIRST_VERSION`, so its screen never opens by itself. Its picture is built with the screen all the same, to prove the frame, and the row in the test tools is where it shows (§5.6).

### 8.3 The page

| Part      | What                                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header    | The one Settings screens have, with "What's new".                                                                                                             |
| A version | A card in `cardBG`, radius 16, padding 16, 16 from the sides and 12 from the next. Number on the left in 13/18 bold, date on the right in 13/18, both `icon`. |
|           | 6 under them the headline in 17/22 bold. 16 under it the lines, as on the screen.                                                                             |
| About row | First in the menu: the star icon, "What's new", the arrow that the rows to other screens have.                                                                |

### 8.4 The line in the bell

The list's own row ([`notifications.md`](./notifications.md), §6.3) with Kiroku's mark for a photo. Nothing new to build.

### 8.5 Texts

All the wording is a **proposal**.

| Where                          | English      | Czech                  |
| ------------------------------ | ------------ | ---------------------- |
| Over the headline              | New in 1.0.6 | Novinky ve verzi 1.0.6 |
| The button (`common.continue`) | Continue     | Pokračovat             |
| The row in About, and the page | What's new   | Co je nového           |

### 8.6 What wasn't picked

- **A sheet over Home** with the sentence, three lines, "Got it" and "See all 8 changes". It leaves Home in view and closes with a tap beside it. Petr chose the whole screen.
- **The same sheet under a picture.** The same, and every big release would need its picture.
- **A card on Home** in the tip jar card's place. Nothing opens by itself, but it pushes the calendar down by about 150 until somebody deals with it.
- **The bell alone**, for big releases too. The quietest, and the easiest to miss.
- **A screen for every release.** 1.0.5 and 1.0.6 went out a day apart.

### 8.7 What isn't drawn

Built the way the rest of the app does it:

- The screen as it slides in, and the button while it rests.
- The desktop browser's frame around it.
- The row in the test tools.
- Any picture but the first.
- The page with twelve versions on it.

---

## 9. Where it lives

Suggested. The builder of each piece may know better.

| Piece                               | Where                                                              |
| ----------------------------------- | ------------------------------------------------------------------ |
| Notes, icons, which notes open      | `src/libs/WhatsNew/`                                               |
| The screen, its host, the pictures  | `src/components/WhatsNew/`, the host around `PlusFullScreenHost`   |
| The chance and what it gives way to | `WhatsNewOpener`, `@libs/WhatsNew/opening`, `@libs/RecapOpening`   |
| The page                            | `src/screens/Settings/`, route `settings/about/whats-new`          |
| The field                           | `src/types/onyx/Preferences.ts`, `src/libs/actions/Preferences.ts` |
| The stamp for new accounts          | `completeOnboarding` in `src/libs/actions/Onboarding/`             |
| The flag                            | `WHATS_NEW` in `CONST.FEATURES`                                    |
| Accepting the field                 | `kiroku-api`: `src/routes/preferences/`                            |
| Writing the notes                   | `.claude/skills/release-notes/`                                    |

---

## 10. Building it

Seven small pieces. 2 comes first in the app. 3, 4 and 6 need only 2 and can go side by side. 5 needs 1 and 4.

| #   | Piece                | What's in it                                                                                                                                                                                                                                                                                                |
| --- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The field in the API | kiroku-api accepts `whats_new_seen_version`, keeps the higher one, and returns it with the preferences. Deployed before piece 5 reaches a store.                                                                                                                                                            |
| 2   | Notes and rules      | The type, the icon list, the files for 1.0.5 to 1.0.7, the function that says which notes open for a version seen, an app version and the flags. The flag, off. Tests for the rules in §2 and the limits in §5.2.                                                                                           |
| 3   | The page             | The route, the page and the row in About, behind the flag.                                                                                                                                                                                                                                                  |
| 4   | The screen           | The screen as §8.1 has it, the picture's frame and the 1.0.6 picture, the short-screen rule, the heading for screen readers, the row in the test tools. It doesn't open by itself yet.                                                                                                                      |
| 5   | Opening it           | The host, the chance (§3), what it gives way to, the 300 and 400 ms rules, closing by the back button and Escape, hiding the screens under it from screen readers, the field in the app, the stamp at the end of onboarding, the Plus page staying away. Tests for every row of the table in §2 and for §3. |
| 6   | The release flow     | The `release-notes` skill writes the notes file and drafts the bell's line. `DEPLOYING.md` gets the order in §5.5.                                                                                                                                                                                          |
| 7   | Turning it on        | Petr's. Internal builds first.                                                                                                                                                                                                                                                                              |

Before piece 7, on an iPhone, an Android phone and the web:

- A tap on the plus button while the screen slides in starts a session, and the screen comes back on the first return after that session has ended.
- Android's back button closes it and doesn't leave the app.
- VoiceOver and TalkBack read the headline first and can't reach Home under it.
- The smallest phone drops the picture and scrolls.
- An account that saw it on one device doesn't see it on the other.

---

## 11. Later, and what changed since #92

Later:

- **Counting** how many people saw a screen and how far they scrolled, once product events are on ([`experiments.md`](./experiments.md)).
- **A line of a screen that opens something**, such as "Try it" for the feature.
- **Publishing the bell's line from the release flow**, when there's a command for announcements.
- **More languages.**

Issue #92 was written before the app had preferences on the server, the bell, the feed's one-time screen and the Plus page. Against it:

- No new API route and no separate stored value. The mark is a field in the preferences.
- Skipped versions get the newest big release's notes, where #92 showed the current version's only.
- It's a whole screen that opens under the rules in §3, where #92 put a modal after the terms.
- It isn't waiting for the public launch any more.

Marking a release by hand, shipping the text in the build and keeping new accounts out are as #92 had them.

---

## 12. Decisions for Petr to confirm

Made while writing this, where his answers were silent. Each stands unless he changes it.

**What people see**

| Decision                                                                             | Why                                                                                                                        |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| The screen never opens while a session is live, and there's no quiet time after one. | Somebody who's out wants the plus button. The Plus page also waits 8 hours after a session; for news that seemed too much. |
| It counts as seen when it's up, not when Continue is tapped.                         | One showing is the promise. Counting the tap would bring it back after a crash or a kill.                                  |
| Skipped versions get one screen, for the newest big release.                         | Two screens in a row is a queue to tap through.                                                                            |
| A new account's first screen is the next big release.                                | They've just seen the app as it is.                                                                                        |
| No X and no drag to close.                                                           | Continue is always in view, and a drag has to scroll the list.                                                             |
| Continue rests for 400 ms.                                                           | Without it a tap aimed at the plus button, which sits behind it, closes the screen unread.                                 |
| A short screen drops the picture.                                                    | The sentence matters more. The feed's one-time screen does the same.                                                       |
| Without a picture, short notes sit in the middle of the screen.                      | Three lines at the top of an empty screen look unfinished.                                                                 |
| Sample nights in pictures are modest.                                                | A picture that shows off a heavy night is an ad for drinking.                                                              |
| The page starts with 1.0.5 to 1.0.7 and holds 12 versions.                           | The text exists. Older notes than that are about an app nobody has.                                                        |
| "New in 1.0.6", "What's new", and the button says Continue.                          | Continue is the feed's screen's word and is already translated.                                                            |

**Behind it**

| Decision                                                                                     | Why                                                                                                        |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| The notes are files in the app, in both languages, outside `src/languages`.                  | They're written once with the store notes. In `src/languages` every old release would be translated again. |
| A headline is at most 100 characters where the notes open, a line at most 110, eight lines.  | Four lines of headline, two of text, and the App Store's eight bullets.                                    |
| The notes are merged before the last staging build, not just before the checklist is closed. | The production deploy ships what staging built. Text committed after that build isn't in the app.          |
| Testers see the screen in the staging build and not again from the store.                    | It's the only review the text gets on a phone.                                                             |
| The bell's line for a smaller release is Petr's to publish, by hand.                         | Announcements go out through the admin API only. Not every release needs one.                              |
| A release whose main feature is off waits, and newer notes take its place.                   | Nobody should be told about something they can't find, or get last month's news after this month's.        |
| The flag is off for internal builds too until piece 5 has been checked on phones.            | A screen that opens by itself and misbehaves reaches every tester at once.                                 |
| The stamp at the end of onboarding is written even with the flag off.                        | Otherwise accounts made in the meantime get old news when the flag is turned on.                           |
