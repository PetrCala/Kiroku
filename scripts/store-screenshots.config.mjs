/**
 * Configuration for `scripts/frame-app-store-screenshots.mjs`.
 *
 * Edit this file to change device sizes, locales, the visual theme, and the
 * caption text per screenshot. The raw (unframed) captures you feed in must
 * live at:  RAW_DIR/<locale>/<shot.raw>   (see paths below).
 *
 * IMPORTANT (Apple Guideline 2.3.3): the framed output composites your REAL
 * app captures onto a marketing background. Never replace the capture itself
 * with fabricated UI: the screenshot content must match the shipped app.
 */

// ─── Paths (relative to the repo root) ──────────────────────────────────────
const RAW_DIR = 'fastlane/store-screenshots/raw';
const OUT_DIR = 'fastlane/store-screenshots/framed';

// ─── Output device sizes (portrait, EXACT App Store pixel dimensions) ────────
// 6.9" satisfies the mandatory largest-iPhone slot and ASC will down-scale it
// for 6.7"/6.5". Add/remove sizes as needed.
//
// `kind` scopes which shots render on a device: a shot renders on a device only
// when their kinds match ('phone' is the default for both). This keeps the
// phone shots off the tiny watch slot and the single watch shot off the phones.
//
// `upload: true` marks the sizes that are actually uploaded to App Store
// Connect, and `--stage` stages exactly those. The other three are rendered for
// reference but MUST NOT be fed to `asc.mjs shots`, because ASC derives the slot
// from the pixel size and two of ours collide:
//   • 6.7 (1290x2796) maps to the same APP_IPHONE_67 slot as 6.9 (1320x2868),
//     so uploading both puts every shot in that slot twice, past its limit of
//     10. Ship 6.9 and let Apple scale it down.
//   • A version may carry only ONE Apple Watch display type; a second set is
//     rejected with HTTP 409
//     MULTIPLE_APPLE_WATCH_SCREENSHOT_TYPES_NOT_ALLOWED_IN_VERSION. SERIES_4
//     (368x448) is the slot ASC demands before it accepts a submission whose
//     build embeds the watch app, so that is the one that ships.
// The captions have to be readable in a store's search results, where the images
// are small. At this size every caption takes two lines, so the phone is equally
// big on all of a set's images.
const phoneTheme = {
  captionSizeRatio: 0.074,
  captionTopRatio: 0.045,
  gapRatio: 0.03,
  bottomRatio: 0.035,
};

const devices = [
  // iPhone 16/17 Pro Max
  {
    id: '6.9',
    width: 1320,
    height: 2868,
    kind: 'phone',
    upload: true,
    theme: phoneTheme,
  },
  // iPhone 15 Pro Max
  {id: '6.7', width: 1290, height: 2796, kind: 'phone', theme: phoneTheme},
  // ─── Apple Watch (Apple Watch MVP Phase 6.3) ──────────────────────────────
  // The watchOS companion is a functional remote (MVP Phases 4 and 5), so the
  // watch is embedded in the App Store build again and ASC refuses the iOS
  // submission until an Apple Watch screenshot exists. The refusal names
  // APP_WATCH_SERIES_4 specifically, and only ONE watch display type may exist
  // on a version, so SERIES_4 is the only one marked `upload`. The other two
  // sizes still render, as a reference for when Apple moves the goalposts.
  //
  // Unlike the iPhone shots, the watch capture does not come from fastlane
  // `snapshot` (a watchOS UI test can't drive a phone-tethered remote, and an
  // unpaired sim only shows the reconnect screen). The `watch` job of
  // screenshots.yml captures it from a paired simulator pair with `simctl io`
  // (see contributingGuides/SCREENSHOTS.md; manual capture into
  // RAW_DIR/<locale>/watch.png stays a valid fallback). Each output is
  // exact-size, which is how `asc.mjs shots` knows the slot to file it under.
  {id: 'watch-368', width: 368, height: 448, kind: 'watch', upload: true}, // APP_WATCH_SERIES_4
  {id: 'watch-396', width: 396, height: 484, kind: 'watch'}, // APP_WATCH_SERIES_7
  {id: 'watch-410', width: 410, height: 502, kind: 'watch'}, // APP_WATCH_ULTRA
  // ─── Google Play ─────────────────────────────────────────────────────────
  // Play rejects the iPhone frames: each side must be 320-3840 px and the long
  // side at most twice the short one (1320x2868 is 2.17:1). 1080x1920 is the
  // 9:16 size Play recommends. Not `upload`, because that marks ASC sizes;
  // `play.mjs screenshots` reads framed/<locale>/play-phone/ directly.
  {
    id: 'play-phone',
    width: 1080,
    height: 1920,
    kind: 'phone',
    store: 'play',
    theme: phoneTheme,
  },
];

// ─── Locales (must match RAW_DIR subfolders and caption keys below) ──────────
const locales = ['en-US', 'cs'];

// ─── Capture-side identifiers (single-source the fastlane `snapshot` matrix) ──
// The ingest mapper (scripts/ingest-store-screenshots.mjs) reads fastlane
// `snapshot` output and copies it into RAW_DIR. `captureLocales` maps each
// framing locale above to the locale folder `snapshot` writes (it emits
// `en-US` / `cs-CZ`; the framing pipeline uses `en-US` / `cs`).
// `captureSourceDevice` is the iPhone folder to read from, the 6.9"/1320×2868
// master that every output size is derived from, so the iPad capture is not
// consumed here. Keep this in sync with the first device in fastlane/Snapfile.
const captureLocales = {'en-US': 'en-US', cs: 'cs-CZ'};
// The Play listing language for each framing locale, used by
// `play.mjs screenshots` to find framed/<locale>/play-phone/ for a listing.
const playLocales = {'en-US': 'en-US', cs: 'cs-CZ'};
const captureSourceDevice = 'iPhone 17 Pro Max';

// ─── Visual theme ───────────────────────────────────────────────────────────
const theme = {
  // Background gradient stops (top → bottom). Use one entry for a solid color.
  // Kiroku brand gold (`yellowStrong` #F5C400) → deeper amber.
  background: ['#FFD23F', '#F5A623'],
  captionColor: '#1A1A1A', // dark text reads cleanly on the gold background
  // Bold font already shipped in the app bundle (reused by generate-icons.mjs).
  captionFont: 'assets/fonts/native/ExpensifyNeue-Bold.otf',
  captionSizeRatio: 0.046, // caption font size as a fraction of canvas width
  captionMaxWidthRatio: 0.86, // wrap captions to this fraction of canvas width
  captionTopRatio: 0.07, // caption block top margin (fraction of height)
  gapRatio: 0.045, // gap between caption block and the screenshot
  bottomRatio: 0.06, // bottom margin below the screenshot
  screenshotMaxWidthRatio: 0.82, // screenshot width cap (fraction of canvas width)
  cornerRadiusRatio: 0.055, // screenshot corner radius (fraction of its width)
};

// ─── Demo-account data contract (READ BEFORE ANY CAPTURE RUN) ───────────────
// Captures come from the live `APPLE_DEMO_*` account, so that account's data IS
// the marketing copy. In 2026-07 the shipped set was captured from an account
// whose data actively worked against the app: a friend list of seven people each
// labelled "1h sober" / "2Y sober", a month totalling 84.5 units, single days of
// 33.2 and 23.5 units, and a session itemising 33 drinks. Apple rejected the
// version under Guideline 1.4 (Physical Harm) saying the app is "marketed as a
// blood alcohol content calculator"; a per-person sobriety timer published as a
// screenshot is the most plausible thing a reviewer read that way.
//
// Before dispatching a capture, shape the demo account so every shot shows
// people who are MODERATING. The targets hold for the demo friends too, whose
// evenings are in the feed and on the Friends tab (units-to-colors defaults are
// yellow=5, orange=10, from src/libs/actions/User.ts):
//
//   • Alcohol-free days must dominate: >= 20 green days in the captured month.
//   • 8-10 drinking sessions in the month, ~30 units TOTAL (not 85).
//   • NO red day tiles (a red tile means >10 units in one day) and NO black
//     tiles (black = the self-reported blackout flag). Yellow, with at most one
//     orange, is the look we want.
//   • The biggest single session stays <= 5 units, i.e. 2-3 drinks. Never
//     capture a session summary itemising double-digit drink counts.
//   • Friend rows must read as elapsed time since a logged session ("3h" /
//     "last session"), never as a claim about anyone's bodily state. If a
//     capture shows the word "sober" next to a person, the build predates the
//     fix and MUST NOT be uploaded.
//
// What each shot needs on top of that:
//
//   • Time zone: Europe/Prague for the demo account, its friends and the
//     simulator (screenshots.yml sets the runner's). Shoot in the evening,
//     Prague time, so the clock and "In session since" agree with an evening
//     out and nothing has to be faked.
//   • Friends: six, with ordinary first names.
//   • Feed: the two newest finished sessions belong to two different friends.
//     Each has a photo, a one-line caption friends can see, 2 to 3 units and
//     about two hours. The two friends use different free palettes, and neither
//     session is private. Drinks and caption match what is in the photo.
//   • Friends tab: two friends are in a live session, with 1 or 2 units each,
//     mostly beer. Live sessions are seeded on their own, 45 minutes after the
//     dispatch, because the capture build comes first.
//   • Calendar and Trends: the demo account's own month, as above.
//   • Colors: the demo account uses a free palette other than Classic.
//   • Language: the captions people typed don't translate, so the account is
//     seeded once per language, before that language's capture. Sessions keep
//     the app's default names, which it translates itself.
//   • Photos are never committed. They come from a folder given to the seeder.
//
// ─── Screenshots, in store order ────────────────────────────────────────────
// `snapshot` is the capture name the UI test emits (ios/KirokuUITests/
// ScreenshotTests.swift → `<snapshot>.png`); the ingest mapper copies it to
// `raw` (the filename inside RAW_DIR/<locale>/). `caption` is keyed by locale.
// Captions follow contributingGuides/COPY_VOICE.md: social first, never
// anything that celebrates drinking *volume*. These were approved word for word
// on 2026-12-28; don't reword one in passing.
//
// Seven store shots, numbered in store order. The UI test takes them in another
// order (see the test). Order matters on the store page: friends come first,
// then logging and adding friends, then what the app gives back.
//
// `07_Colors` is Home in the dark theme, showing the calendar in the account's
// own palette. The Session colors screen can't be used: its sample week has a
// 12-unit and a 20-unit day, and it is pinned above the palettes
// (`stickyHeaderIndices` in ColorPaletteScreen), so no scrolling hides it.
const shots = [
  {
    snapshot: '01_Feed',
    raw: '01-feed.png',
    caption: {
      'en-US': 'Track your drinks with your friends',
      cs: 'Zapisuj si drinky spolu s přáteli',
    },
  },
  {
    snapshot: '02_Friends',
    raw: '02-friends.png',
    caption: {
      'en-US': "See who's out right now and what they're having",
      cs: 'Mrkni, kdo je zrovna venku a co si dává',
    },
  },
  {
    snapshot: '03_LiveSession',
    raw: '03-session.png',
    caption: {
      'en-US': 'Add a drink and put your phone away',
      cs: 'Přidej drink a telefon zase schovej',
    },
  },
  {
    snapshot: '04_AddFriends',
    raw: '04-add-friends.png',
    caption: {
      'en-US': "Scan a code and you're friends",
      cs: 'Naskenuj kód a jste přátelé',
    },
  },
  {
    snapshot: '05_Calendar',
    raw: '05-calendar.png',
    caption: {
      'en-US': 'See your whole month at a glance',
      cs: 'Celý měsíc vidíš na první pohled',
    },
  },
  {
    snapshot: '06_Trends',
    raw: '06-trends.png',
    caption: {
      'en-US': 'Kiroku works out your trends for you',
      cs: 'Trendy ti Kiroku spočítá samo',
    },
  },
  {
    snapshot: '07_Colors',
    raw: '07-colors.png',
    caption: {
      'en-US': "Pick your colors so friends know it's you",
      cs: 'Vyber si barvy, ať tě přátelé poznají',
    },
  },
  // Apple Watch shot (kind: 'watch'). Renders ONLY on the watch devices. It has
  // no fastlane `snapshot` source; the `watch` CI job captures it to
  // fastlane/screenshots/ios/watch/watch.png and the ingest mapper fans that
  // one file out to RAW_DIR/<locale>/watch.png for every locale (the watch UI
  // follows the watch simulator's system locale; only this caption is
  // localized).
  {
    kind: 'watch',
    raw: 'watch.png',
    caption: {
      'en-US': 'Add a drink from your wrist',
      cs: 'Přidej drink rovnou z hodinek',
    },
  },
];

export default {
  RAW_DIR,
  OUT_DIR,
  devices,
  locales,
  theme,
  shots,
  captureLocales,
  captureSourceDevice,
  playLocales,
};
