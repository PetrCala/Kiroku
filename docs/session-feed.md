# The session feed

How Home's feed goes from a list of your own sessions to the place you open Kiroku for: your evenings and your friends', newest first, with the photos in front.

This builds on the Sessions v2 plan ([`sessions-v2.md`](./sessions-v2.md), §10). What exists today, behind the `SESSION_FEED` flag (off): your own sessions as compact rows, a 56 pt thumbnail, and a row of friends who are drinking now.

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

F1, F2, F4, F5 and F6 are Petr's (2026-12-15). F3, F7 and F8 are proposals that stand unless he changes them.

---

## 2. The card

Order of importance, which the design has to make visible:

1. **Who and when.** Avatar, display name, session name, relative day. On your own card too: in a mixed list "you" has to be as quick to spot as a friend.
2. **Photos.** Full card width. One photo fills it; several swipe sideways in place, with a count. Tapping one opens it full screen. The card reserves the photo's height from its stored `w` and `h`, so nothing jumps when it loads.
3. **The numbers.** Units is the one that stands out, in the app's own type and the session's scale colour. Duration and drinks by type support it.
4. **Caption**, up to three lines, then "more".
5. **Live badge** while the session is running.

**A card without photos is the normal case, not the fallback.** Most sessions have no photo, and a session entered afterwards has a date but no times, so it has no duration either. That card has to look finished with a name, a day, the units and the drinks. No grey placeholder, no "add a photo" nag on somebody else's card.

**Units follow the owner's own settings** (`drinks_to_units`, `units_to_colors`, palette), as a friend's calendar does today, so the same night never shows two different numbers.

Tapping the card opens the session's page. A "..." button holds:

- on yours: make private (or visible to friends), edit, add photos
- on a friend's: open profile, report

Logging stays first: the start button floats above the feed, the live card stays at the top of Home, and nothing in the feed takes their place.

---

## 3. The session page for a friend's session

It doesn't exist yet: the summary page reads only the signed-in user's sessions. The feed needs a read-only version of it, with the same photos, numbers and caption as the card, the full drink breakdown, and a report action. No edit, private switch, note, or timezone row.

Route: the existing `drinking-session/:sessionId/summary`, with an optional `ownerID`. Absent means the signed-in user, so every current link keeps working.

The full-screen photo viewer (swipe, pinch to zoom, close by dragging down) is new as well, and serves both the card and the page.

---

## 4. Contract

### 4.1 `GET /v1/feed?limit=&before=`

**Friends' sessions only.** The app already holds your own sessions, offline edits included, and merges them in itself (§4.2). Your own data then has one source and shows up at once.

- `limit`: 1 to 50, default 20. Anything else is a 400.
- `before`: the opaque `nextCursor` of the previous page. Omitted for the newest page.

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

  /** Reserved for shared sessions: other friends in the same one. */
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
- **Photos come with signed urls**, so a page needs no request per card. They expire as they do today (15 minutes); after that the app asks the existing `GET /v1/images/session-photos`.
- **Equal start times are common.** Sessions entered afterwards carry only a date, so many share one stamp. The cursor has to break ties (start time, then session id, then owner), and paging must neither skip nor repeat one. This needs a test.
- **Read on demand**: one bounded `start_time` query per friend, merged on the server. No precomputed copy per user.
- A page may come back short after filtering. `nextCursor` alone says whether there's more.
- **A page may also come back long.** When one friend's read fails, the page goes out without them, and their sessions come with the next page that succeeds. These can be newer than what's already loaded, so the app sorts the whole list and never just appends a page.

### 4.2 What the app does with it

- The list is the union of `sessionFeed` items and your own sessions from `cachedDrinkingSessions`.
- **The floor rule**: while friends' pages remain, show your own sessions only down to the oldest loaded friend item. Otherwise an old session of yours sits where a friend's newer one will later push in.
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

## 5. Pieces

| Piece                                                           | Repo       | Needs                      |
| --------------------------------------------------------------- | ---------- | -------------------------- |
| A. Card, session page and viewer looks                          | none       | nothing; ends in a pick    |
| B. `GET /v1/feed`                                               | kiroku-api | nothing                    |
| C. Caption and default visibility                               | kiroku-api | nothing                    |
| D. Photo capture: camera, several at once, reachable while live | Kiroku     | nothing                    |
| E. Feed data and cards                                          | Kiroku     | A, B                       |
| F. Friend's session page, photo viewer                          | Kiroku     | A, B                       |
| G. Caption field, privacy setting, one-time screen              | Kiroku     | A, C                       |
| H. Phone build, then the flag                                   | Kiroku     | E, F, G, API in production |

E, F and G touch different files and can run side by side. E owns `src/components/SessionFeed`, its hook and its Onyx key. F owns the summary screen, `SessionPhotoGallery` and the new `SessionPhotoViewer`, which takes `{photos, initialIndex, sessionId, ownerID, onClose}`. G owns the details tab, the note and caption screens, and Settings > Privacy.

Everything the user would notice stays behind `SESSION_FEED` until H. The API goes to production before any app build that needs it.

---

## 6. Why no algorithm

Ranking answers "there's more than you can read, so what comes first?" A feed of friends you know by name doesn't have that problem: there are a few new cards a day at most, and people want to see all of them.

Speed isn't a reason for it either. The cost of a page is the database reads, one per friend, and sorting a few hundred rows is free in any language. A separate Rust service would add a deploy, a security boundary and a second copy of the privacy rules to speed up the part that takes no time.

Come back to this when people regularly open the app to more unread cards than they scroll through. The first step then is small: unseen first, then newest.

---

## 7. Later, and what has to hold for it

- **Reactions and comments.** They hang off a session's owner and id, never off a feed item, so they survive any change to the feed. The card keeps a free row at the bottom for them. The design should show the card with and without it.
- **Comments need more than a button**: reporting, blocking, moderation and a notification setting come with them.
- **Sharing outside the app.**
- **Live updates** of friends' cards. Focus and pull to refresh are enough to start.
- **Shared sessions** (Sessions v2 W6c): one card, several people, through `with_uids`.
