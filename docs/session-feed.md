# The session feed

Home's feed is the place you open Kiroku for: your evenings and your friends', newest first, with the photos in front.

This builds on the Sessions v2 plan ([`sessions-v2.md`](./sessions-v2.md), §10). It's on for everyone since 1.0.5 (`SESSION_FEED`), and a remote `false` still switches it off. The API goes to production before any app build that needs it.

---

## 1. Decisions

| #   | Decision                | Choice                                                                                                                                                                                                             |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1  | Where it lives          | **On Home, below the calendar** (Sessions v2 decision 15 stands). No new tab.                                                                                                                                      |
| F2  | Whose sessions          | **Yours and your friends'**, in one list. Friends only; there's no public audience.                                                                                                                                |
| F3  | Order                   | **Newest first by session start, nothing else.** No ranking (§6).                                                                                                                                                  |
| F4  | Notes                   | **The note stays private**, as the note screen promises. A new optional **caption** is what friends read on the card.                                                                                              |
| F5  | What friends see        | **What they already see in your calendar, plus photos, name and caption**: units, drinks by type, duration, and the blackout colour. Never the note.                                                               |
| F6  | Default audience        | **Friends.** A one-time screen explains the feed before it first appears and offers a default for new sessions (friends or private). The same choice lives in Settings > Privacy.                                  |
| F7  | Keeping one session out | **Private is the one mechanism.** There's no "hide from the feed but leave in the calendar" state: two kinds of hidden are harder to trust than one. It must be reachable from the card itself.                    |
| F8  | Tone                    | **A diary, not a contest.** No rankings, records, streaks, "biggest night" or praise for a high number, anywhere in the feed. Both stores forbid encouraging excessive drinking, and it isn't what the app is for. |
| F9  | The look                | **"Behind the number"** (§8): the units and the session's strip sit along the bottom of the card, and of the photo when there is one.                                                                              |

F1, F2, F4, F5, F6 and F9 are Petr's (2026-12-15). F3, F7 and F8 are proposals that stand unless he changes them.

---

## 2. The card

Order of importance. It isn't the order on screen: in the chosen look (§8) the caption sits above the photo and the numbers lie on it.

1. **Who and when.** Avatar, display name, session name, relative day. On your own card too: in a mixed list "you" has to be as quick to spot as a friend.
2. **Photos.** Full card width. One photo fills it; several swipe sideways in place, with a count. Tapping one opens it full screen. The card reserves the photo's height from its stored `w` and `h`, within the limits in §8.4, so nothing jumps when it loads.
3. **The numbers.** Units is the one that stands out, in the app's own type. The strip under it shows the night drink by drink, so how heavy it was is plain at a glance (§8.5). Duration and drinks by type support it.
4. **Caption**, up to three lines, then "more".
5. **Live badge** while the session is running.

**A card without photos is the normal case, not the fallback.** Most sessions have no photo, and a session entered afterwards has a date but no times, so it has no duration either. That card has to look finished with a name, a day, the units and the drinks. No grey placeholder, no "add a photo" nag on somebody else's card.

**Units follow the owner's own settings** (`drinks_to_units`, `units_to_colors`), as a friend's calendar does today, so the same night never shows two different numbers, and its colour is always at the same level: green, yellow, orange or red by the owner's own thresholds.

**The palette is the owner's** too, on Home as in a friend's calendar, unless you've chosen your own palette for others in Settings (Petr, 2026-12-17). A palette is a person's signature, and the length of the strip already says how heavy the night was, so the colours don't have to be in yours to be read. A card, the session page and the photo viewer opened from either all draw it the same.

Tapping the card opens the session's page. A "..." button holds the menu (§8.9).

Logging stays first: the start button floats above the feed, the live card stays at the top of Home, and nothing in the feed takes their place.

---

## 3. The session page for a friend's session

A read-only version of the summary page, with the same photos, numbers and caption as the card, the full drink breakdown, and a report action (§8.7). No edit, private switch, note, or timezone row.

Route: the existing `drinking-session/:sessionId/summary`, with an optional `ownerID`. Absent means the signed-in user, so every current link keeps working.

The full-screen photo viewer (swipe, pinch to zoom, close by dragging down) serves both the card and the page.

---

## 4. Contract

### 4.1 `GET /v1/feed?limit=&before=`

**Friends' sessions only.** The app already holds your own sessions, offline edits included, and merges them in itself (§4.2). Your own data then has one source and shows up at once.

- `limit`: 1 to 50, default 20. Anything else is a 400.
- `before`: the opaque `nextCursor` of the previous page. Omitted for the newest page.

Home also sends `joined=1`, for sessions had together ([`joined-sessions.md`](./joined-sessions.md)).

The answer is an Onyx update in the usual envelope:

- `sessionFeed`: `set` on the first page, `merge` on later ones. Replacing the first page is what removes an unfriended person's or a newly private session from a device.
- `userDataList[ownerUid]`: `profile` and the drawing preferences (§4.4) for each owner on the page. Preferences go out as `null` and then the value, so they replace what the device had.
- a `feedPage: {nextCursor: string | null}` sidecar, as `sessionsPage` does today.

```ts
type SessionFeedData = {
  items: Record<FeedItemId, FeedItem>; // key: `${ownerUid}_${sessionId}`
};

type FeedItem = {
  owner_uid: UserID;
  session_id: DrinkingSessionId;
  session: FeedSession;

  /** Other friends in the same shared session. */
  with_uids?: UserID[];
};

/** An allowlist. A field that isn't named here doesn't leave the server. */
type FeedSession = {
  schema_version?: 2; // absent on legacy sessions
  name?: string;
  caption?: string;
  start_time: number;
  end_time: number;
  timezone?: string;
  type: 'live' | 'edit';
  ongoing?: boolean;
  blackout?: boolean;
  entries?: Record<EntryId, {ts; key; count; volume_ml?; abv?}>;
  drinks?: DrinksList; // legacy sessions only
  photos?: Record<
    PhotoId,
    {path; w; h; added_at; url: string; expires_at: number}
  >;
};
```

Rules the server has to keep:

- **Same gate as every friend read**: friendship, blocks, bans, `hide_from_all`, `hidden_from`. Then private sessions are dropped.
- **Allowlist, never a blocklist.** `note` is absent because it isn't listed. A field added to sessions later stays private until somebody adds it here on purpose.
- **`schema_version` goes out as stored.** The app reads `entries` only when it's `2`, so without it every v2 session counts zero drinks. It can't be inferred from `entries`, which is missing on a v2 session with nothing logged yet.
- **Deleted entries are dropped.** A deleted drink stays in `entries` with `deleted: true`, and the app skips it by that flag. The flag isn't on the allowlist, so an entry sent without it would count as a drink again. This needs a test.
- **Photos come with signed urls**, so a page needs no request per card. They expire as they do today (15 minutes); after that the app asks the existing `GET /v1/images/session-photos`. A photo that has a smaller file for the card comes with a url for that too ([`session-photo-card-size.md`](./session-photo-card-size.md)).
- **Equal start times are common.** Sessions entered afterwards carry only a date, so many share one stamp. The cursor has to break ties (start time, then session id, then owner), and paging must neither skip nor repeat one. This needs a test.
- **Read on demand**: one bounded `start_time` query per friend, merged on the server. No precomputed copy per user.
- A page may come back short after filtering. `nextCursor` alone says whether there's more.
- **A page may also come back long.** When one friend's read fails, the page goes out without them, and their sessions come with the next page that succeeds. These can be newer than what's already loaded, so the app sorts the whole list and never just appends a page.

### 4.2 What the app does with it

- The list is the union of `sessionFeed` items and your own sessions from `cachedDrinkingSessions`.
- **The floor rule**: while friends' pages remain, show your own sessions only down to the oldest loaded friend item. Otherwise an old session of yours sits where a friend's newer one will later push in. It holds the other way round too, while older sessions of your own aren't loaded yet.
- Friends' feed items stay out of `cachedDrinkingSessions`: that map is expected to hold a contiguous run per person, and the calendar relies on it.
- Two items with the same session id are one shared session and get one card. Yours wins.
- The first page is read again when Home gains focus (at most once a minute), on reconnect, and on pull to refresh.
- Offline shows what was loaded last. A photo whose url has expired keeps its space and shows the cached image if there is one.

### 4.3 Caption

`caption?: string`, at most 300 characters, on the session. It follows `name` through every path: start and update payloads, its own op (`set_caption`), legacy sessions without promoting them, and the type in the app. In a shared session it's the member's own, like the note, and lives on their projection.

### 4.4 Default visibility

`default_session_visibility: 'friends' | 'private'` in `user_preferences`. Absent means `friends`.

The app sets it on new sessions. The server also applies it when a **new** session arrives without a `visibility`, which covers older app versions and the watch. It never touches a session that already exists.

The one-time screen records `feed_intro_seen_at` (a timestamp) in `user_preferences`, so it shows once per person and not once per device.

**The feed doesn't wait for it (Petr, 2026-12-15).** Sessions of someone who hasn't seen the screen yet, for example on an older app version, still appear in their friends' feeds. Friends can already open those sessions from the calendar. So `GET /v1/feed` never filters on `feed_intro_seen_at`; only the owner's app reads it.

Both keys are the owner's business. Friends get only the preferences needed to draw a session (`drinks_to_units`, `units_to_colors`, the palette keys, `first_day_of_week`), from `/v1/feed` and from the existing friend preferences route alike.

---

## 6. Why no algorithm

Ranking answers "there's more than you can read, so what comes first?" A feed of friends you know by name doesn't have that problem: there are a few new cards a day at most, and people want to see all of them.

Speed isn't a reason for it either. The cost of a page is the database reads, one per friend, and sorting a few hundred rows is free in any language. A separate Rust service would add a deploy, a security boundary and a second copy of the privacy rules to speed up the part that takes no time.

Come back to this when people regularly open the app to more unread cards than they scroll through. The first step then is small: unseen first, then newest.

---

## 7. Later, and what has to hold for it

- **Reactions and comments.** They hang off a session's owner and id, never off a feed item, so they survive any change to the feed. They get a row at the bottom of the card when they come (§8.6).
- **Comments need more than a button**: reporting, blocking, moderation and a notification setting come with them.
- **Sharing outside the app.**
- **Live updates** of friends' cards. Focus and pull to refresh are enough to start.
- **Shared sessions**: one card, several people, through `with_uids`. Joined sessions have a card of their own instead ([`joined-sessions.md`](./joined-sessions.md)).

---

## 8. Look

Petr picked "Behind the number" out of three finished directions on 2026-12-15. Every card ends in the same large number, with the session's strip as its bottom edge, and a photo slides in behind it. Two costs came with the pick: the number covers and darkens the bottom third of a wide photo, and the app has to remember what you've already seen for the "3 new" count.

The drawings are on [the design canvas](https://claude.ai/artifact/UMkq3pmF9kRswk8y9xF5PJ) (private to Petr): the artboard `Compare-B`, the page `#page-dirB` and the artboards that start with `B-`. Where they differ from this section, this section wins. What Petr changed after them:

- No heading over the feed ("The feed is self-explanatory"), and no card or line where there are no friends or no sessions ("no need for explanations"), 2026-12-16. So no "3 new" chip beside a heading either.
- The strip is the night drink by drink, not the drawn four-part scale (2026-12-17, §8.5), and its edge follows the card's corners.

**Proposal** marks what wasn't drawn, and two drawn choices that go beyond looks: dropping the "Last session" banner and the feed during your own session. Petr has seen those two and hasn't commented. Proposals stand unless he changes them.

Sizes are in points on a 375 wide screen, and type is size/line height. Widths follow the screen: the card is the screen minus 32, so 343 here and at most 448 in the 480 wide frame the app gets on a desktop browser. Photo heights grow with it.

### 8.1 Type and colour

Styles are in `src/styles/index.ts`, colours are theme colours unless the table says otherwise.

| Text                                                   | Drawn                              | Style                                                             |
| ------------------------------------------------------ | ---------------------------------- | ----------------------------------------------------------------- |
| Name                                                   | 15/20 bold                         | `textNormal` + `textStrong`                                       |
| Caption, breakdown rows                                | 15/20                              | `textNormal`                                                      |
| Session name and day, "units", duration, private label | 13/18, `textSupporting`            | `mutedTextLabel`                                                  |
| "Live", the floating button, the photo count (white)   | 13/18 bold, `text`                 | `textLabel` + `textStrong`                                        |
| Units                                                  | 44/48 bold, figures of equal width | `sessionSummaryUnits`                                             |
| Drink counts                                           | 13/18 bold, `textSupporting`, same | `sessionSummaryTallyText`, without the pill `sessionSummaryTally` |
| Breakdown title                                        | 13/16, `textSupporting`            | `sectionTitleSimple`                                              |
| One-time screen title                                  | 22/28 bold                         | `textHeadlineH1`                                                  |

| Surface                          | Colour                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Card, breakdown card, report row | `cardBG`                                                                     |
| Screen, floating button          | `appBG`                                                                      |
| Outline of the floating button   | `border`                                                                     |
| "...", lock and menu icons       | `icon`                                                                       |
| Live dot                         | `danger`                                                                     |
| Behind a menu                    | `overlay` at `overlayOpacity`, which the app's sheets already use            |
| Anything on a photo              | its own, the same in both themes, because the photo doesn't change with them |

White on a photo is the existing `white`. The other two photo colours:

- `photoScrim`, `#0D1117`: the dark gradient, the photo count, the round back button, what the strip lies on, and what the edges of its blocks are worked out against. Each uses its own opacity, given below.
- `photoScaleEdge`, `#F0F6FC`: what the edges of the strip's blocks are moved toward on a photo.

### 8.2 Home around the feed

- **No heading** (Petr, 2026-12-16). The first card starts 16 below the line under the calendar.
- **Cards** have 12 between them. After the first few comes a row of people you may know ([`friend-suggestions.md`](./friend-suggestions.md), §7).
- **Without any cards** the feed is nothing at all: no text, no spinner while the first page is read, and no gap (Petr, 2026-12-16). The calendar ends Home and can still be scrolled and pulled to refresh.
- **There's no "Last session" banner** while the feed is on: the newest card says the same thing. (**Proposal**)
- **During your own session** the live card is at the top as today, and the feed waits below. Your running session isn't repeated in the feed; it joins when it ends. (**Proposal**)
- **Friends who are drinking now** are live cards in the feed; there's no separate row of them. (**Proposal**)

**Where the first card doesn't fit on the first screen** (the smallest phones, 667 high), the number of new cards floats as a button at the bottom left: 20 from the edge, 44 high, radius 22, 1 pt outline, the shadow `0 4px 12px rgba(0, 0, 0, 0.16)`, with 8 of padding on the left and 14 on the right. It holds up to three faces, "3 new from friends" and a 12 pt `DownArrow`, 8 apart. A face is 24 inside a 2 pt `appBG` ring, and each overlaps the one before by 8. The button is vertically centred on the start button, never reaches it, and fades out after 24 of scrolling. If you turn back before the first card's top row has come into view, it returns; once you've got that far, it's gone (Petr, 2026-12-25; how far that is: **proposal**). Tapping it scrolls to the first card, with its 16 above it. It shows only when the first card's top row, which says whose it is and when, measures below the visible part of Home: anywhere else the new cards are in plain sight. (The tap and the measuring: **proposal**)

**What counts as new (proposal).** The contract has no "last seen" mark and doesn't need one: it can stay on the device. Start time won't do for it, because a session entered afterwards arrives today with last week's date. So the app keeps the ids of friends' items that are no longer new, per signed-in user. An item gets there when its card has been on screen, and the whole first page does once you scroll to the feed, however little of it you go through (Petr, 2026-12-25). New is every friend's item on the first page that isn't among them. The count is taken when Home gains focus, so it doesn't tick down while you scroll. With nothing stored yet, as after a fresh install, there's no button. A whole page of new items reads "20+ new from friends".

**A session that lands while you look (Petr, 2026-12-28, of the trial: "I like how this looks"; the numbers are a proposal).** The cards that were there make room, and the new one stands out:

- **When.** One or two new cards come among cards that are showing, Home is in front, and the place where the first card starts is on screen. A first load, three or more new cards at once, a later page, and anything that lands while you're scrolled past that place are put where they go with no motion.
- **The cards that were there** glide to their new places in 280 ms on `cubic-bezier(0.2, 0, 0, 1)`.
- **The new card** fades in over 200 ms, starting 80 ms later, so the card that glides out of its place has begun to make room. A wash of `appColor` at 30% lies over it in the card's shape for half a second and then fades away in 0.9 s.
- **The row of people you may know** keeps its place after the second card, so the card that was second goes to after it. That card doesn't glide across the row: it's in its new place at once and fades in like a new one, without the wash.
- **A card fades in at once where nothing glides out of its place.** With two new cards and that row showing, both cards above the row go to after it, so the new ones don't wait the 80 ms: the top of the feed would be empty for that long.
- **With reduced motion on** nothing glides. The cards are in place at once, and the new one still fades in under its wash.

The "new from friends" button and what counts as new don't change, and neither does what loads or when. The rules are in `feedArrival.ts`, and the glide is in `SessionFeedCell.tsx`. A card that has glided is drawn somewhere other than its `top` says, so whatever needs a card's place asks the list or measures the view.

**Back to the top (Petr, 2026-12-26: "use best practice of what apps usually use here"; the details are a proposal).** Two ways up from deep in the feed:

- **A tap on the Home tab while on Home** scrolls to the top. Already there, nothing happens. From another tab it only switches, and Home is where it was left. A screen opened from Home covers the tabs, so the tap can't be made there. The code is `useScrollToTopOnTabPress`; any tab's screen can use it.
- **A button, "Back to the top"**, in the place and the look of "3 new from friends": bottom left, level with the start button, never as far as it. The two never meet, since that one is gone after 24 of scrolling. It isn't there while you read down. It comes when you turn back up by 48, once you've been three screens deep, which only a Home of four screens or more allows. It goes when you read on by 24, within one screen of the top, on the tap, and when you leave Home. At the very end of the feed the line there has the same button, so this one waits until that is out of view. The rules are in `backToTop.ts`.

With reduced motion on, both jump instead of scrolling. A scroll the user doesn't make, such as the one from a tap on the iPhone's status bar, doesn't bring the button.

### 8.3 The card

`cardBG`, radius 12, everything clipped to it, no outline and no shadow. From the top:

1. **Who and when**, 44 high, with 10 above, 12 to the left and nothing to the right. Below it 8 when a caption or photo follows, otherwise 6.
   - Avatar 40, then a gap of 12.
   - The name on one line. Your own card says "You". Beside it, 8 away, the live badge or the private label (§8.6).
   - Session name and day on one line, "Advent market · 2 days ago". The name is `getSessionDisplayName`, the day `formatRelativeDay`. It cuts off with an ellipsis.
   - "...": a 44 x 44 target with a 16 pt icon.
2. **Caption**, inset 12, with 12 below it before a photo and 8 before the number. Three lines, then "… more" in bold `icon` colour. Tapping "more" opens the rest in place. (**Proposal**; the tap wasn't drawn.)
3. **The photo with the number on it** (§8.4), or without a photo **the number row** in the text colours, inset 12, with 8 below it.
4. **The strip** (§8.5), the card's bottom edge.

A tap on a photo opens the viewer. A tap anywhere else except "..." and "more" opens the session's page.

**The avatar and the name open the person's profile** (Petr, 2027-01-01, about the avatar; the rest is a **proposal**). It's how Strava splits its feed: a person leads to the person, the activity to the activity. Your own open your own profile.

- The avatar takes taps in 58 x 58, out to the card's edges. The name takes them as wide as it is, up to the card's edge but not down, because the session's name is right below.
- Only on a card that stands among other people's: on Home and on a crew's page. In a list of one person's sessions there's nobody to go to, and the whole card opens the session.
- In a row that is one person among several, only the avatar does it ([`joined-sessions.md`](./joined-sessions.md) §8.1).
- To a screen reader the card stays one button. Its way to the profile is "..." (§8.9), or the top of the session's page.

The card needs one accessibility label that says everything on it: whose session, its name, the day, the units, the duration, live or private. The strip is hidden from screen readers, so a blackout has to be said there. (**Proposal**)

### 8.4 The photo

Full card width. Its height is the width divided by the photo's `w / h`, kept between 4:5 (429 high at 343 wide) and 4:3 (257), and the photo is cropped to fill.

With several photos the oldest comes first, as in the gallery, and its shape sets the height for all of them, so the card doesn't change size while you swipe. (**Proposal**)

Several photos have to be plain to see before anyone swipes. Petr picked Instagram's cues on 2026-12-17: the photos stay full width, one at a time, with a count and dots. A peek of the next photo, a one-time nudge and a collage were turned down.

- **Count**: "1/3" in a pill, 12 from the top and right, 24 high, 10 of padding at the sides, radius 12, `photoScrim` at 72%, white. It stays on screen; it doesn't fade. A single photo has no pill.
- **Dots** (Petr, 2026-12-17), centred on the photo 8 above the number row: one for each photo, 8 across and 6 apart. The current one is `white`, the rest `white` at 50%. Not the app's yellow: yellow is a session colour, and in the Brand palette it's the app's own. Five at most; with more photos the row keeps the current dot in its middle except near either end, and an outer dot with more photos beyond it is drawn at 60% of the size. A single photo has none. They let touches through, and screen readers skip them: the count says the same.
- **Gradient** up from the bottom edge, as tall as the number row and strip plus 52, which makes 112, and 16 more with dots (8 of dots, 8 below them): `photoScrim` at 86% at the bottom, 62% at 55% of the way up, 0 at the top. White text keeps a contrast of at least 5:1 this way, even on a white photo.
- **The number row** lies on the gradient, inset 12, all white. It lets touches through, so swiping and tapping work across the whole photo.
- **While it loads**, the space is `skeletonBase` with the gradient and the number already on it. (**Proposal**)

### 8.5 The number and the strip

The card, the session page and the viewer draw the same block, so it's one component (`SessionNumberBlock`) that takes the units, the colour, the duration, the drinks by type and one by one, and whether it's on a photo.

**The number row**, 48 high:

- On the left the units. After a gap of 8, two lines centred beside them: "units" over the duration. Without a duration only "units".
- On the right, at least 12 away, the drinks by type: a 16 pt icon (13 for a small beer, as on the session screen), 3, the count, and 12 between types. They come in `DrinkData` order. The session screen's order is the signed-in user's own and would be wrong on a friend's card.
- **When the drinks don't fit** beside a long number, they wrap onto a second line, aligned right, with 4 between the lines. Two lines still fit into the 48, and a third makes the row grow. (**Proposal**)

The units of a friend's session use the friend's `drinks_to_units`, as §2 says, and the colour level below uses the friend's `units_to_colors`. The palette is the friend's too (§2).

**The strip** is the night drink by drink (Petr, 2026-12-17: "the drink-by-drink with color palette of each of the users. That way, the intensity of the session is not lost, and is immediately obvious."):

- **A block** is one drink, in the order they were drunk (`drinkBlocks` in `SessionNumbers.ts`). Its colour is the level the night had reached with it, `convertUnitsToColors` of the units so far: green, yellow, orange or red by the owner's thresholds, in the owner's palette. So the last block always has the session's colour. A drink that counts 0 units has no block.
- **Its width** is its units over 12, or over the night's total when that's more. 12 units fill the strip and a longer night fits its own total, so below 12 a unit is as long on every card, whatever the number of drinks. Half a unit is half as wide.
- **A gap of 2** follows each block, inside its share, so it doesn't change how long a unit is. The last block of a night that fills the strip has no gap and reaches the right edge.
- **The rest is empty**: nothing is drawn after the last block, no track (Petr, 2026-12-17, from the mockup he picked). Off a photo the gaps and the rest show the card or the page.
- **At 0 units** nothing is drawn, and the strip keeps its 6 so the cards keep their rhythm. (**Proposal**: the mockup he picked had it, but he wasn't asked.)
- **Above 48 drinks** neighbours of one colour become one block. The gaps between more would leave nothing to see, and each block is a view. (**Proposal**)
- 6 high, the full width, no inset. Each block has a 1 pt edge in its own colour, or a visible relative of it (`getVisibleSwatchEdge`), worked out against what's behind the strip: `cardBG` and `text` on the card, `appBG` and `text` on a page. On a photo it's `#0D1117` and `#F0F6FC` in both themes.
- **On a photo** the strip lies on `photoScrim` at 72%, so the gaps and the empty rest stay dark on a bright photo. An edge that just makes 3 to 1 against `photoScrim` has 2.8 to 1 left over a pure white photo. (**Proposal**)
- It sits 8 below the number row on a card without a photo, 6 on one with a photo, 10 on the session page.
- **In the corners of a card** the edge follows the card's radius of 12 (Petr, 2026-12-16): on the left of the first block, and on the right of the last block only when the night fills the strip. Every other corner is square. A block is 6 high and can be narrower than 12 (half a unit of a 13 unit night is 11 wide on a 343 card), and a radius larger than its view would be scaled down. So the whole block takes the edge's colour, the card cuts it to shape, and the fill lies 1 inside with a radius of 11. The fill is at least 12 high and 12 wide, tied to its corner, and the block cuts off the rest. One drink of 12 units or more has both corners. A page has no such corners and keeps square blocks; the viewer rounds the strip's own ends (§8.8).
- **A blackout** is one unbroken line over the whole width in the palette's black (`resolvePalette(…).black`), never blocks, with both corners in a card. The visible edge is what shows it in the dark theme. There's no word beside it; the card's accessibility label says it (§8.3).

The live session screen keeps its own four-part bar (`sessionUnitsScale`). Only the feed card, the session page and the viewer draw the strip.

The card has no `SDU` figure.

### 8.6 States

| State                     | What changes                                                                                                                                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live                      | Beside the name an 8 pt `danger` dot, 4, and "Live" in bold `text`. The duration reads "1h 10m so far". A session that was never closed stops being live after 12 hours (`sessionIsExpired`), as in the friend list: no badge and no duration, because nobody knows when it ended. (The 12 hours: **proposal**) |
| Private (only ever yours) | Beside the name a 12 pt `Lock`, 3, and "Only you" in `textSupporting`.                                                                                                                                                                                                                                          |
| Entered afterwards        | `type` is `edit`: no duration, only "units" beside the number.                                                                                                                                                                                                                                                  |
| Blackout                  | One black line for the strip, no blocks (§8.5). Nothing else changes.                                                                                                                                                                                                                                           |
| Nothing drunk             | "0 units", nothing drawn where the strip goes, no drinks. (**Proposal**)                                                                                                                                                                                                                                        |
| No photo                  | The number row in text colours on the card. No placeholder.                                                                                                                                                                                                                                                     |
| Long name                 | The name gives way with an ellipsis. The live badge and the private label never do.                                                                                                                                                                                                                             |
| No friends yet            | Your own sessions, and nothing about friends (Petr, 2026-12-16).                                                                                                                                                                                                                                                |
| No sessions at all        | Nothing under the calendar (§8.2, Petr, 2026-12-16).                                                                                                                                                                                                                                                            |
| End of the list           | "That's every session from you and your friends." centred in 13/18 `textSupporting`, 8, then "Back to the top", a 44 high target in bold 13/18. 28 above, 96 below. Only when no older page is left, of yours or theirs.                                                                                        |

Dark and light differ only in the theme colours. Whatever lies on a photo looks the same in both.

**Reactions later** (§7): a row 44 high under the strip, inside the card, inset 12, each a 22 pt icon, 6, and its count in bold 13/18, with 20 between them. Don't build it now, and don't leave an empty space for it.

### 8.7 A friend's session page

**With photos**

- The photo runs edge to edge, 400 high on a 375 wide screen whatever its shape, up to the top of the screen and under the status bar, which needs light content there.
- On it a round back button (44, `photoScrim` at 60%, a white 20 pt `BackArrow`), 8 from the left and 6 below the status bar, and the photo count, 16 from the right and level with its middle.
- The number row is inset 16 here, the gradient reaches 72 above it, and the strip runs edge to edge 10 below it. Several photos get the card's dots (§8.4) above the number row, and the gradient then reaches 72 above them.
- Below, inset 16: 16, the avatar row as on the card but without "...", 12, the whole caption with no line limit. The whole row opens the friend's profile, not only the avatar and the name: there's no session left to open here. (**Proposal**)

**Without photos**, the normal case, and it was never drawn. **Proposal**: the page opens with the same things in the card's order.

- The standard header with a back button (`HeaderWithBackButton`), then the avatar row, inset 16.
- 12, then the whole caption.
- 12, then the number row in text colours, inset 16.
- 10, then the strip from edge to edge on `appBG`. It closes the top of the page, as it does under a photo.

No picture area, no icon standing in for one.

**Both** go on after a gap of 20:

- The drinks in a `Section` as on the summary page: radius 20, padding 20, the title, 12, then rows with a 20 pt icon, a gap of 12, the name and the count, 12 apart. The summary page's row of three stats would repeat what's on top, so it's left out.
- 12, then "Report this session", a row 52 high, radius 20, with a 20 pt `Info`. It opens the report screen with the session's id, which starts on a "session" reason ("Inappropriate session", **proposal**) and sends the id with that reason, harassment and "something else". If the server can't find the session, the report is filed against the person.

Your own sessions use the summary page instead. Its photos open in the viewer too. With the session replay on, that page opens with this top as well, under its own header and with everything for managing the session below it (docs/session-replay.md, 1.1).

### 8.8 The viewer

Black in both themes, over everything.

- At the safe area a bar 56 high, inset 8: `Close` (18 in a 44 target) on the left, "1 of 3" in bold 15/20 in the middle, "..." (16 in 44) on the right, all white. A single photo has no count.
- The photo is fitted whole, never cropped, between the bar and the number.
- At the bottom, inset 16 and 20 above the safe area: the number row in white and 8 below it the strip with its photo edge, clipped to a radius of 3. No name and no caption.
- Opened from a joint card it holds everybody's photos ([`joined-sessions.md`](./joined-sessions.md) §8.1). The number and "..." are then those of the session the photo on screen is on, and 8 above the number is whose it is, as on the card.
- It opens at the photo that was tapped, or the one on screen when the count was tapped.
- Dragged down and let go of, the photo flies off at the speed it was thrown and the viewer fades with it, in 0.1 to 0.2 s. On iOS the modal then goes without a fade of its own, so the screen underneath scrolls at once.
- "..." is about the photo here: on a friend's "Report this photo", on yours "Remove this photo" with a confirmation. A shared session has no "Remove". (**Proposal**; the drawing opens the card's menu.)

### 8.9 Menus

The app's `PopoverMenu`, which is a sheet from the bottom on a phone: radius 16 at the top, `modalBackground`, rows with 12 and 20 of padding and 20 pt icons. There's a title row, inset 20 with 8 below it: avatar 28, 12, then "**Marek** · Advent market, 2 days ago" in 13/18. Rows are at least 52 high.

| On             | Rows                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Yours          | `Edit` "Edit session", `AddImage` "Add photos", `Lock` "Make private" with "Only you will see this session" under it, `Delete` "Delete session" in red |
| Yours, private | The third row reads "Show to friends". (**Proposal**)                                                                                                  |
| A friend's     | `Person` "Open Marek's profile", `Info` "Report this session"                                                                                          |

Your own sessions have this menu everywhere: the "⋮" of a row in a list of sessions and of the session's page open the same one (`SessionMenu`), with the session's name, day and units as its title row. On the session's page "Add photos" is left out, because that row only opens this page. From a joint card there's also a row that takes your session out of the others ([`joined-sessions.md`](./joined-sessions.md)). A shared session has no "Add photos".

"Delete session" doesn't ask. The session goes at once, and a bar at the bottom offers to undo it for 5 seconds. The server is told only after that (`SessionDelete`). A shared session asks first.

### 8.10 The one-time screen

- **Preview** at the top, under the status bar: 238 high on `cardBG`, edge to edge. In it a real card at 60% of its size, on an `appBG` sheet with a radius of 24 that's cut off at the bottom. It's decoration, hidden from screen readers.
- 20, then inset 20: the title, 8, the text in 15/20 `textSupporting`, 20, the question in bold 15/20, 8.
- **Two choices** with 8 between them, at least 64 high, radius 12, `cardBG`, a 2 pt outline that's `text` on the chosen one and `border` on the other. On the left a 20 pt ring in the outline's colour, with a 10 pt `appColor` dot when chosen. Title in bold 15/20 over 13/18. "Friends" is chosen at first.
- At the bottom, on the safe area: the last text in 13/18 `textSupporting`, 12, and a large `success` `Button`, "Continue".
- **On a short screen** it doesn't fit: the drawing takes about 770 of the 812. Drop the preview first, then let the rest scroll. (**Proposal**)

The preview shows cards without a photo: the app has no sample photo with a clear licence yet. Never use a photo from someone's session.

**Open:** the text says friends see your sessions "in the same colors as your calendar". It doesn't say outright that this includes blackouts. The recommendation is to add a sentence; Petr hasn't decided.

## 9. The list of your own sessions

A tap on a day in your own calendar opens all of your sessions, at that day (Petr, 2026-12-25). It's a personal version of Home's feed: the same card (`SessionFeedCard`), so a change to the card shows in both. It comes with the `SESSION_FEED` flag, so it's on for everyone. With the flag switched off remotely, and in a friend's calendar always, the tap opens the older list of days. The code is in `src/components/OwnSessionList`, inside `DayOverviewScreen`.

The sheet that a day opens in the enlarged calendar, and a long press on a day with several sessions in any of your calendars, shows that day's sessions as the same cards (`OwnDaySessions`). What a card does there is the same too: both lists get their cards from `useOwnSessionCards`. A friend's sheet keeps the older rows.

What differs from Home:

- **Only yours, and the running one too.** There's no live card above this list, so the running session is in it, with the drinks from the live copy. Until it's over it has no menu and a tap opens its live screen.
- **The day itself, not how long ago**: "Dec 11", or "Dec 11, 2024" in another year.
- **A long press edits**, as on the older rows. There's no swipe for Edit and Delete, because a sideways drag on a card turns its photos. Both are in the "..." menu.
- **Where it opens.** Newest first, with the latest session of the day at the top. A day without any opens at the last session before it. Going back leaves the calendar at the month the user scrolled to.
- **The search** stays above the list. It looks in the name, the caption, the note, the drinks and the date, in the language of the app, without case and diacritics. Every word has to match: "dec wine" is every December session with wine. It runs on the device, which holds the whole history soon after launch. Until then it reads the rest first, and says so when that fails. Clearing it goes back to the day the user was at.
- **A swipe to the right goes back**, from anywhere on the list. On photos that swipe sideways it turns them back instead. On iOS a card's first photo lets it through, since there's nothing before it.
- **No totals or counts**, not even over the results (F8).

## 10. The sessions on a profile

A profile shows that person's sessions under their calendar, as the cards of Home's feed: your own profile and a friend's alike (Petr, 2026-12-15 and 2027-01-01: "pretty much filtered feed to them only"; [Kiroku#2017](https://github.com/PetrCala/Kiroku/issues/2017)). It comes with the `SESSION_FEED` flag. Switched off remotely, the profile is as it was before. The code is `ProfileSessionFeed` and `useProfileSessions`, with `useOwnSessionPages` (Home's) and `useFriendSessionPages` behind them.

The profile's own parts (the overview, the friends row, the month card, the calendar) are the header of one list, and the cards are its rows, as on Home.

What differs from Home:

- **One person's sessions.** No cards of several people, no people you may know, and nothing about what's new. A card seen here still counts as new on Home. (**Proposal**)
- **Only where the calendar is.** A private profile, a blocked one and one that couldn't be loaded have no cards. When the server stops giving somebody's sessions (unfriended, blocked, hidden), the cards go with the calendar, also in the middle of a scroll. Without any sessions there's nothing under the calendar (§8.2).
- **The running session.** A friend's is there, as live. Your own isn't until it's over, as on Home. (**Proposal**)
- **"..." on a friend's card** has "Report this session" only: "Open Marek's profile" would open the page you're on. Your own cards keep their menu (§8.9).
- **"Manage"** is a "..." in the header bar. It used to be the last thing on the profile, and a list that loads more as you scroll has no end to put it at. (**Proposal**)
- **The end of the list** says "That's every session you've logged." on your own profile and "No older sessions." on a friend's. Never "every session" there: the ones they keep private aren't in it, and the line mustn't say so either way.
- **The day** is how long ago, as on Home, not the date as in the list of your own sessions (§9). (**Proposal**)

**How it pages.** Nothing changes on the server: both kinds of profile read `GET /v1/users/:uid/sessions`, 20 sessions at a time.

- **Your own** cards come from `cachedDrinkingSessions`, as your side of Home's feed does, through the same hook. Your own writes keep that map right.
- **A friend's** map can be out of date. Every read merges into it, and a merge takes nothing out: not a caption or a photo that's been taken off a session, and not a session that its owner has deleted or made private since. Such a session goes only once the calendar's read covers it (below) or somebody opens it. So a friend's list is read from the top on every visit, as Home's feed is, and it shows only the sessions those reads brought, as they brought them. That costs one more request for each visit, next to the calendar's.
- **Until the first answer** a friend's list shows what the device holds, so the cards are there at once, and offline too. The answer then takes out what's no longer theirs to show.
- **The calendar above** reads the map, and its own read keeps the map right for the months it asks for. The server answers that read with every session from those months that the viewer may see, so a session the device holds there and the answer doesn't carry is taken out with it (`src/libs/GoneSessions.ts`). The day loses its colour, the session goes from the day overview, and its card goes from the list. That read goes three months back on a profile, and a year or more once the calendar is enlarged or a day is opened.
- **Older than those months** the read says nothing, and the device may hold a friend's sessions from a visit in an earlier run that went further back. The enlarged calendar shows what the device holds, so those can't stay unchecked. A read that goes a year back or more also takes out every older session that no answer has brought since the app started. What the friend still has comes back as they have it now: the enlarged calendar looks for the next older session by itself when the oldest month it read is empty, and otherwise the months are read as they're scrolled to. A shorter read, as a profile's first three months, takes nothing older out: the months up to a year back show at once when the calendar is enlarged, and the read it makes then checks them.
- **What can still outlive its delete** is a session older than the months read that an answer has brought since the app started. It goes once a read reaches its month, or with the first read a year deep after the app is next started. In a browser, a second tab that has read a friend's history further back keeps this tab from taking their older sessions out.
- **A page with nothing to show.** The server leaves a friend's private sessions out of a page after it has cut it, so a page can come empty and still not be the last one. The reading then goes on by itself, 100 at a time, until a page brings something or none is left.
- **A page that didn't come** is asked for again on the next scroll to the end, or when the connection is back. A list without cards has no end to scroll to, so after a server error it stays empty until the profile is opened again.
- **Once per visit.** The list isn't read again while the profile stays open. (**Proposal**)

Each photo card of a friend asks for its signed urls itself (`useFeedPhotos`).

Not part of this: opening a session from a friend's day overview, whose rows still can't be tapped.
