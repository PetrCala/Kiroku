# Sessions v2 (RFC)

Status: **accepted (2026-09-16); all design questions settled (2026-09-11)**
Last updated: 2026-09-16
Authors: Petr Čala, from the design conversations of 2026-08-28 to 31 and 2026-09-10 to 11
Tracking: epic #1661 (workstreams #1662 to #1671)

This document is the plan for reworking drinking sessions: how drinks are captured, what a session records, how a live session is surfaced, session identity (names, photos), a feed on Home, and **communal shared sessions**. It fixes the data model and write protocol first so every later piece is born compatible with shared sessions, even though shared sessions ship last.

---

## 1. Goals and non-goals

**Goals**

- A session is a precise event log: every drink has its own identity, timestamp, source and optional volume/ABV.
- The live session is the first thing you see while it runs, in the app and on the lock screen.
- Sessions have identity: a name, photos, and an explicit visibility.
- Home gains a feed of sessions below the calendar.
- One shared session that several people log into, with an admin, rounds and drink attribution. This is the feature that sets Kiroku apart.
- Offline keeps working exactly as today: nothing a user logs is ever lost, whether solo or shared.

**Non-goals (for now)**

- Extra capture fields (venue, mood, food/water, price). The model leaves room for them; none ship in v2.
- Kudos or comments on sessions.
- BAC in any form. Grams of ethanol and standard drink units only (App Store rejection #3, Guideline 1.4).
- Plus-gating. Everything in v2 is free; the model must not make gating hard later.
- Rebuilding the sync/offline transport. `SequentialQueue`, the persisted request queue, update-ID gap repair and the debounced live flush encode a year of fixes and stay.

---

## 2. Locked decisions

| #   | Decision                                               | Choice                                                                                                                                                               |
| --- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Drink storage                                          | **Entry rows with stable ids** (`entries/{entryId}`), replacing `drinks[timestamp][drinkKey]`. Legacy data is read through an adapter and backfilled.                |
| 2   | Shared sessions                                        | **Communal**: one shared session document with members, an admin, rounds and claims. Not Strava-style linked personal sessions.                                      |
| 3   | Write protocol                                         | **Operations, not snapshots.** Small idempotent ops (`add_entry`, `claim_entry`, ...) applied by the server. Solo sessions move onto it too (§5.6).                  |
| 4   | Per-user data for shared sessions                      | A **server-written projection** per member in `user_drinking_sessions/{uid}/{sessionId}`, so calendar, statistics, the watch and old clients keep working untouched. |
| 5   | Rounds ("add a drink to all")                          | **Auto-accepted**, each person can decline.                                                                                                                          |
| 6   | Unclaimed drinks                                       | **Count toward the session total**, toward nobody's personal stats until claimed. **No claim time limit.**                                                           |
| 7   | Drinks for people who haven't joined yet               | Logged as **unclaimed**. Joining prompts the new member to pick which are theirs. No placeholder members.                                                            |
| 8   | Entries logged offline after the close                 | **Accepted** if their timestamp falls inside the session window plus a grace period, and **flagged as late**. The session doesn't reopen.                            |
| 9   | Member cap                                             | **40**.                                                                                                                                                              |
| 10  | Explicit invites                                       | **Friends only** at first.                                                                                                                                           |
| 11  | Joining by link/QR/code as a non-friend                | **Joining makes you friends with the host**, behind a clear confirmation that spells out what that reveals (§7.3).                                                   |
| 12  | Drinks inside a shared session                         | **Visible to every member** by default, friends or not. Finer hiding can come later.                                                                                 |
| 13  | "Members can invite"                                   | **On** by default; the admin can turn it off.                                                                                                                        |
| 14  | Cold start with a live session                         | **Opens straight into the live session.**                                                                                                                            |
| 15  | Home layout                                            | **Calendar on top, feed below it.** While a session is live, the live card sits above both.                                                                          |
| 16  | Live Activity (iOS) and ongoing notification (Android) | **Ship together.**                                                                                                                                                   |
| 17  | Extra capture fields                                   | **None for v2.**                                                                                                                                                     |
| 18  | Plus-gating                                            | **Nothing gated yet**; may change later.                                                                                                                             |
| 19  | Storage of shared sessions                             | **Promote on share**: a session moves to `shared_sessions` the first time it's shared (§4.1).                                                                        |
| 20  | Grace period for late entries                          | **12 hours** after the close.                                                                                                                                        |
| 21  | Editing and deleting an entry                          | **The author and the target** can edit or delete it; **the admin** can also delete it.                                                                               |
| 22  | Joining while you have your own live session           | **Offer to move your drinks in**, with "keep separate" as the alternative (§7.5).                                                                                    |
| 23  | Account deletion inside shared sessions                | **Entries targeting the deleted user are removed**; entries they logged for others stay, with the author anonymized.                                                 |
| 24  | Sharing a session after it ended                       | **Not in v2.** Join codes exist only while a session is live.                                                                                                        |

Since 2026-12-26 there's an alternative to decision 2, behind a flag of its own so the two can be compared: everybody keeps their own session and the sessions are linked. See [`joined-sessions.md`](./joined-sessions.md).

---

## 3. Where we start from

Checked against `master` on 2026-09-11 (app `4d5ea8c1`, API `3b1deb18`). Much of what v2 needs already has a foundation.

### 3.1 The session today

- `DrinkingSession` (`src/types/onyx/DrinkingSession.ts`) has `start_time`, `end_time`, `timezone`, `drinks`, `drinksTimeParts`, `blackout`, `note`, `ongoing`, `type`. No name, visibility, photos or schema version. The server's sweep writes `auto_closed`, but the app type doesn't have it.
- Drinks are `DrinksList = Record<DrinksTimestamp, Drinks>`, with `DrinkEntry = number | {count, volume_ml?, abv?}` (`src/types/onyx/Drinks.ts`). The object form exists, but nothing produces it yet (`DrinkingSessionUtils.ts`: "the v2-B UI is the only producer of overrides").
- Live taps key drinks by `Date.now()`, so live data is close to an event log. Sessions edited after the fact collapse onto one synthetic timestamp.
- Removing a drink is a heuristic: `removeDrinksFromList` always takes `'removeFromLatest'`. Drinks have no identity, so the watch keeps its own timestamp bucket and "never deletes a drink the phone logged" (`KirokuWatchCore/LiveSessionController.swift`).
- **Units are computed twice.**
  - Legacy `calculateTotalUnits` multiplies count by a per-type factor and ignores volume/ABV. It's used by the session window, the overview, the last-session hook and `DataHandling`.
  - The Statistics pipeline (`buildDrinkEvents`, `sdu.ts`: grams = ml × abv × 0.789) handles volume/ABV.
- `CONST.SESSION_NAME_CHARACTER_LIMIT` (80) exists, but it only validates the note.

### 3.2 Writes and sync

- **Client.**
  - `SequentialQueue` + `PersistedRequests`, `OnyxUpdateManager` gap repair, `OfflineWithFeedback`.
  - Live-session buffering: `ONGOING_SESSION_DATA`, `ONGOING_SESSION_SYNC`, `UNSYNCED_SESSION_WRITES`, and the debounced live persist (`scheduleLiveSessionPersist` / `flushLiveSessionPersist`, 500 ms).
  - The queue's conflict-resolver hook exists; P generalized it so session ops coalesce while duplicate `RECONNECT_APP` requests are still dropped (#1678).
- **Server.**
  - `POST /v1/sessions/update` stores the session **verbatim**: a whole-object upsert where the last write wins.
  - It checks only `start_time`, plus limits of 50 keys, 64 KB and depth 8 (`routes/sessions/index.ts`).
  - Live sessions are mirrored in full into `user_status/{uid}` (`latest_session_id`, `latest_session`).
- **Idempotency keys** ship since P: every queued write carries one stable key that survives retries and restarts, and the server answers a replay from a per-user key record with a 7-day TTL, mounted on `/v1/sessions/*` (#1675, kiroku-api#145).
- **Reconnect catch-up is wired** since P (#774): `reconnectApp` runs when connectivity, the realtime connection or the foreground returns, sending `lastUpdateIDAppliedToClient`; the server replays only the missed log entries when the gap fits, and falls back to the full payload otherwise. Cold start still does a full `openApp` (#1676, kiroku-api#146).
- The per-user update log exists and is solid: `publisher.publish` keeps a transactional `last_update_id` and a 500-entry log, and `GET /v1/updates` backfills.
- The auto-close sweep (`lib/sessions/closeStale.ts`) flips `ongoing` in an RTDB transaction, then finalizes with a plain multi-path update. It stays off unless `config/auto_close_default_hours` is set.

### 3.3 Surfaces and infrastructure

- **Home** (`src/screens/HomeScreen.tsx`) already has a compact calendar. A live session shows as a banner with a resume action. On a native cold start the app opens on Home.
- The live route is `drinking-session/:sessionId/live`, reachable at `kiroku://`. iOS doesn't register the `kiroku://` scheme in `Info.plist`, though, so universal links (#1642) are the tap target to rely on.
- **Session photos are half built.**
  - `/v1/images/upload-url` + `/finalize` accept `kind: "session"`, with a `session_images/{uid}/{sessionId}/` prefix, a 5 MB cap and ownership checks.
  - Finalizing a session photo is a no-op stub.
  - Moderation (`lib/moderation.ts`) runs only when `IMAGE_MODERATION_ENABLED` is set.
  - The app has `CONST.IMAGE_UPLOAD_KIND.SESSION`, but nothing uses it.
- **GPS per drink** exists (`user_session_locations`).
- **Feature flags** have a remote override since P: `FeatureFlags.isEnabled` checks `config.feature_flags` before the compile-time `CONST.FEATURES` default, and admin routes broadcast a change live (#1677, kiroku-api#147). See `contributingGuides/FEATURE_FLAGS.md`.
- **Version enforcement** is `app_settings.min_supported_version`, checked by the client, plus a server-forced 426.
- `GET /v1/users/:uid/sessions?from=` returns every session from a start time, **with no limit or cursor**.
- **Account close** nulls database subtrees but **deletes no storage objects** (neither `avatars/` nor `session_images/`).
- **No notifications or Live Activity** on `master` yet. Push is in flight (Kiroku#1640; the API side, kiroku-api#138, is merged).

---

## 4. Data model

The core idea: **a solo session and a shared session have the same shape.** A shared session is a session whose member list is longer than one. The append-heavy part (the drinks) is a map keyed by client-generated ids, so two people logging at the same time write to different keys and never conflict. The rare metadata fields (name, end time) are last-writer-wins, arbitrated by the server.

### 4.1 Where sessions live

| Path                                       | What                                                                            | Written by   |
| ------------------------------------------ | ------------------------------------------------------------------------------- | ------------ |
| `user_drinking_sessions/{uid}/{sessionId}` | A **solo** session (canonical), or **my projection** of a shared session        | server (ops) |
| `shared_sessions/{sessionId}`              | A **shared** session (canonical): meta, members, entries                        | server (ops) |
| `session_join_codes/{code}`                | Join code to session id, expiry, creator. Server-only, like #139's invite codes | server       |
| `user_status/{uid}`                        | Live-session mirror for friends (exists today); learns about shared sessions    | server       |

**Promotion on share.** Every session starts solo, canonical in `user_drinking_sessions`. The first time it gets a second member, or a join code is created for it, the server **promotes** it: it copies meta and entries into `shared_sessions/{sessionId}` and turns the owner's record into a projection. The session id doesn't change, so links, the live route and the Live Activity keep working. The ~95% of sessions that are never shared cost nothing extra, and reads of solo sessions don't change.

We considered the alternative, with every v2 session canonical in one collection and a projection for everyone. It's simpler to reason about, but it doubles every solo write, so we rejected it.

### 4.2 Session meta

```ts
type SessionMeta = {
  schema_version: 2;
  name?: string; // what the user named it; a generated default is shown without one (§9)
  visibility: 'friends' | 'private';
  start_time: number;
  end_time: number;
  ongoing: boolean;
  timezone: string;
  auto_closed?: boolean; // set by the stale-session sweep (#1293)
  photos?: Record<PhotoId, SessionPhoto>;
  // shared sessions only
  admin_uid?: UserID;
  members_can_invite?: boolean; // default true
  closed_at?: number; // server time of the admin's close, for the late-entry rule
};

type SessionPhoto = {
  path: string;
  w: number;
  h: number;
  added_at: number;
  added_by: UserID;
};
```

`note` and `blackout` stay **private per member**. In a shared session they live only in each member's projection, never in the shared document.

### 4.3 Entries

```ts
type SessionEntry = {
  ts: number; // when the drink happened (skew-corrected, §5.5); retro-add allowed
  key: DrinkKey;
  count: number;
  volume_ml?: number;
  abv?: number; // 0..1
  source: 'phone' | 'watch' | 'live_activity' | 'web';
  author_uid: UserID; // who logged it
  target_uid: UserID | 'unclaimed'; // whose drink it is
  round_id?: string; // entries created by one "add to all" share this
  created_at: number; // server time
  edited_at?: number;
  deleted?: true; // tombstone; keys are never removed
  late?: true; // arrived after close, inside the grace window (§6)
  declined?: true; // a round drink its target declined; it returns to 'unclaimed'
};
```

- `entryId` is a client-generated push id (`generatePushID`), so it's time-sortable and can be created offline.
- In a solo session `author_uid === target_uid === owner`.
- `volume_ml` and `abv` fall back to `CONST.DRINK_DEFAULTS` exactly as the Statistics v2 SDU math does today (see `contributingGuides/STATISTICS_V2.md` §3).

### 4.4 Members (shared only)

```ts
type SessionMember = {
  role: 'admin' | 'member';
  status: 'invited' | 'active' | 'left' | 'removed';
  joined_at?: number;
  joined_via?: 'invite' | 'link' | 'code';
  invited_by?: UserID;
};
```

### 4.5 The projection contract

For every active or former member, the server keeps `user_drinking_sessions/{uid}/{sessionId}` in sync:

- meta fields the member may see (name, times, ongoing, timezone, photos), plus `shared: true` and the member's own `visibility`
- **only entries whose `target_uid` is that member**, so personal stats, the calendar and the watch see "my slice" as a normal session
- the member's private `note` and `blackout`

Projections are derived data. An idempotent **rebuild job** (the `status/sync` endpoint is the template) can regenerate any projection from the shared document, so a server bug makes a calendar wrong until the next rebuild, never corrupt.

**Visibility in shared sessions.** The shared timeline is visible to members only. Each member's friends see that member's slice, following that member's own `visibility`. A member who marks the session private hides their slice from their friends without hiding anything from the other members.

---

## 5. Write protocol

### 5.1 Ops

Every change is one small `POST` carrying an op:

```ts
type SessionOp = {
  opId: string; // client-generated, the idempotency key
  sessionId: string;
  type: OpType;
  payload: unknown; // per type
  client_ts: number;
};
```

| Op                                                                   | Who                                                       | Offline?        | Notes                                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------- |
| `add_entry`                                                          | any active member (solo: owner)                           | yes             | `target_uid` = self, or `'unclaimed'`                                                   |
| `edit_entry`, `delete_entry`                                         | the entry's author or target; the admin can also delete   | yes             | delete writes a tombstone                                                               |
| `add_round`                                                          | any active member                                         | yes, optimistic | client pre-generates one `entryId` per target from its membership snapshot; replay-safe |
| `decline_entry`                                                      | the entry's target                                        | yes             | the drink goes back to `'unclaimed'` with `declined: true`                              |
| `claim_entry`                                                        | any active member                                         | yes, optimistic | compare-and-set on `target_uid === 'unclaimed'`; a lost race rolls back                 |
| `set_note`, `set_blackout`, `set_visibility`                         | the member, on their own projection                       | yes             |                                                                                         |
| `rename`, `add_photo`, `remove_photo`                                | admin; photos: any member adds, uploader or admin removes | queued          | re-validated at apply time                                                              |
| `close`, `remove_member`, `transfer_admin`, `set_members_can_invite` | admin                                                     | queued          | re-validated at apply time; can bounce with a permission error                          |
| `leave`                                                              | any active member                                         | yes             | the admin must transfer first, or the server hands admin to the longest-standing member |
| `create_join_code`, `invite`, `join`, `respond_invite`               | see §7                                                    | **no**          | online-only by design                                                                   |
| `start`, `end` (solo)                                                | owner                                                     | yes             | solo lifecycle, today's start/save flows expressed as ops                               |

### 5.2 Server apply

For each op the server:

1. Checks `opId`. If it was already applied, it answers success with the same result. The hardened queue **will** replay requests, and upstream Expensify treats a duplicate as success too.
2. Validates membership and role **against current state**, not the state the client saw.
3. Applies the op as **one RTDB multi-path update**: the entry or meta change, every affected member's projection, and every affected member's update log.
4. Publishes over the **existing per-user Pusher channels**. No per-session data channel is needed: each client keeps one sequenced stream, and the per-member update log with `lastUpdateID` cursors gives shared sessions catch-up replay for free.

At 40 members one entry touches about 80 paths (projection and update log per member), which is well inside RTDB's multi-path limits. Per-member rate limits on ops keep a runaway client from fanning out.

A per-session presence channel ("Petr is pouring one") is a later nice-to-have, for ephemeral state only.

### 5.3 Client

Each op goes through `API.write` with the three buckets: optimistic data (instant UI, my pending entries count in my own stats), success data, and failure data. It's queued in `SequentialQueue`, which survives restarts and never drops transient failures. The queue's conflict-resolver hook becomes the **op coalescer**, for example folding a burst of taps, or an edit right after an add, into one request, as upstream does for comment edits.

Permission failures (a stale admin action from an offline ex-admin) must take a **different failure path from network errors**, so they roll back cleanly instead of leaving an error the user can't dismiss. Upstream learned this the hard way (their `jsonCode` 460 handling).

### 5.4 Destructive membership changes

`remove_member` and `leave` are applied optimistically only as an annotation (pending removal) and committed in success data. That way a concurrent read can't bring back a half-removed member. The pattern is copied as-is from upstream.

### 5.5 Clocks

A phone that's ten minutes off would scramble a shared timeline. The client keeps a server-time offset, derived from server timestamps in API responses, and writes `ts` in corrected time. Upstream Expensify corrects client clocks the same way. Whether the fork kept that code needs checking in P; if not, P builds it. The server stamps `created_at` itself and never trusts client time for ordering decisions like the late-entry rule.

### 5.6 Solo sessions move onto ops: a committed phase

Solo sessions move to the op protocol **as part of W2**, before shared sessions ship. Keeping snapshot writes for solo and ops for shared would mean two write paths to reason about for as long as both exist, and the snapshot path is exactly the one that lets two writers clobber each other. That's already a live bug between the watch and the phone, which both write the full session. W2 rebuilds capture anyway, so that's the cheap moment.

Until then, the server **rejects legacy whole-session writes against shared ids**, so an old client can't overwrite a projection.

---

## 6. Offline and conflict policies

| Situation                                        | Rule                                                                                                                                                                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Everyone logs their own drinks offline           | Disjoint keys; queues drain on reconnect; update replay catches everyone up. Nothing is lost.                                                                                                                         |
| Entry arrives after the admin closed the session | Accepted if `ts` is inside `[start_time, closed_at + 12 h]`, stored with `late: true`. The session doesn't reopen. Outside the window: rejected with a clear message, and the drink is offered as a new solo session. |
| Admin deletes an entry while its author edits it | **Tombstone wins.**                                                                                                                                                                                                   |
| Two members claim the same unclaimed drink       | First to reach the server wins (RTDB transaction, as in the auto-close sweep); the loser rolls back with "already claimed by X".                                                                                      |
| A round drink's target declines it               | It returns to `'unclaimed'` and stays in the session total.                                                                                                                                                           |
| Unclaimed drinks                                 | Count toward the session total, nobody's personal stats. Claimable at any time, including after the close.                                                                                                            |
| Stale admin op (the sender is no longer admin)   | Re-validated at apply time; bounces with a permission error and rolls back.                                                                                                                                           |
| A member leaves or is removed                    | Their entries stay attributed to them: it's their history. Their projection remains.                                                                                                                                  |
| A member deletes their account                   | Entries targeting them are removed and the totals recomputed; entries they logged for others stay, with the author anonymized.                                                                                        |
| Stale ongoing session (#1293 auto-close)         | Staleness uses the **last activity of any member**. Only the sweep or the admin closes a shared session.                                                                                                              |

---

## 7. Invites and joining

Two pieces already in flight are the foundation:

- **Personal friend invite links:** Kiroku#1642 and kiroku-api#139 (`app.kiroku.cz/add/<code>`, QR code, public preview, direct redeem, universal links, `PendingFriendInviteGuard`).
- **Push notifications:** Kiroku#1640 and kiroku-api#138 (FCM device registry, a notifier that respects opt-outs, blocks and bans).

### 7.1 One code per live session

Each shared-capable live session gets **one short code**, for example `K7QX2M`: 6 characters from an alphabet without look-alikes (no `0/O`, `1/I/L`). The same code powers:

- the **link** `app.kiroku.cz/s/<code>`
- the **QR code** of that link
- **manual entry** on a "Join session" screen

Six characters are enough because the code is short-lived: it dies when the session ends, the admin can reset it, and joins are rate-limited. Personal friend codes are 10 characters because they live forever.

### 7.2 The ways in

| Situation                        | Flow                                                                                                                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same table, has the app          | Host taps **Invite** on the live screen: a big QR code, the short code under it, and a "Share link" button. Guest scans with the system camera; the universal link opens the Join screen.                                        |
| Same table, no app yet           | Same scan. The web preview shows the session and the store buttons. After installing, the guest scans again or types the short code. This covers the gap #1642 lists (links don't survive an install) without a third-party SDK. |
| Not there yet (a friend)         | Pick friends from a list. They get a push ("Petr invited you to Friday at U Fleků") and a card on Home, and can accept or decline.                                                                                               |
| Signed out when opening the link | The code is stashed and the Join screen reopens after sign-in and onboarding: `PendingFriendInviteGuard` generalized to both kinds of invite.                                                                                    |
| No signal (the bar basement)     | Joining needs a connection. Meanwhile, drinks for the newcomer are logged as **unclaimed**; they claim them once they're in (§7.4).                                                                                              |

"Members can invite" is on by default, so whoever is holding a phone can show the QR code. The admin can turn it off, reset the code, and remove members.

### 7.3 The Join screen and the friendship confirmation

The Join screen shows a preview: session name, host, member count, how long it's been live. The preview uses public fields only (the same ones #139 exposes).

If the joiner **isn't friends with the host**, joining makes them friends, and the screen must say so plainly before anything happens. Nobody should reveal their history to someone by accident. Draft copy (final wording follows `contributingGuides/COPY_VOICE.md`):

> **Join Friday at U Fleků?**
> You and Petr will become friends. Petr will see your sessions and stats the way friends do, and you'll see theirs.
> Everyone in this session will see the drinks you log in it.
> [Join and add Petr] [Cancel]

Details:

- Friends-only visibility settings (`hide_from_all`, per-friend hiding) keep working, and the confirmation links to them.
- If they're already friends with the host, the screen still shows the one-line "Everyone in this session will see the drinks you log in it" once, then joins.
- Other members don't become friends. The member list shows their name and avatar, with an **Add friend** button on each row.

### 7.4 After joining: claiming drinks

If the session has unclaimed drinks, the new member immediately sees **"These drinks were logged for people who hadn't joined yet. Which are yours?"** They pick any number of them, each one a `claim_entry` op. The same list stays reachable from the session screen at any time, since claims never expire.

### 7.5 Joining while you have your own live session

The Join screen offers **"Move your 3 drinks into this session"** (the drinks become entries of the shared session, attributed to you, and your solo session is removed) or **"Keep separate"** (your solo session stays live).

### 7.6 Guardrails

- The 40-member cap is enforced on the server.
- A block in either direction between the joiner and **any** active member gets the same neutral refusal #139 uses, so nobody learns who blocked whom.
- Joins and code lookups are rate-limited per user and per IP.
- Session names go through the existing profanity filter.
- The invite push is a new `session_invite` type in the #138 notifier, with its own opt-out.

---

## 8. Live-first UX

**In-app (W0, ships first, standalone).** While a session is live, Home shows a live card above the calendar: elapsed timer, total units, inline quick-add for the usual drinks, a photo shortcut. On a **cold start with a live session, the app opens straight into it** (cold start only, so checking stats mid-session doesn't get hijacked).

**Lock screen (W4, iOS and Android together).**

- **iOS**: a WidgetKit extension with a Live Activity and the Dynamic Island. An ActivityKit bridge module shaped like `WatchBridge` starts it with the session, updates it per drink, and ends it with a summary. The timer renders natively (`Text(timerInterval:)`). "+1" buttons via App Intents (iOS 17+) are a stretch goal.
- **Android**: an ongoing notification (its own channel, a chronometer, tap-through via the live deep link), with `timeoutAfter` matched to the auto-close hours so it can't outlive a session the sweep closed.
- **Shared sessions need push updates.** Other members' drinks change your totals while your app is in the background, so the Live Activity can't only update when you log something. The Live Activity push token is registered in #138's device registry, and the server sends updates on ops that change a member's view. Solo sessions don't need this.
- Watch: shows the session name and timer.

---

## 9. Session identity

- **Name**: every session reads as named. Until the user names one, it shows a generated default, in the viewer's language and the session's own timezone, built from when the session started:

  - A session with a real start time gets its weekday and the part of the day it started in: "Friday evening", "Páteční večer". The parts are morning (from 06:00), lunchtime (11:00), afternoon (14:00), evening (17:00) and night (22:00). The hours before 06:00 count to the night before, so a session started on Saturday at 01:00 is "Friday night". Only the start counts; a live session is often left running into the next day, so its end says little.
  - A session entered after the fact has a day but no time of day (its start and end are one stamp, set from the picked date). It gets the weekday alone: "Friday", "Pátek". It keeps the calendar day it was entered for, with no step back.

  The default is worked out wherever the session is shown and is never stored; `name` holds only what the user typed (§15). Renaming is one tap from the session screen and from the session page, and typing the default back returns the session to it. The admin renames shared sessions.

- **Photos**: fill in the server's session-photo finalize step, generalize the image upload component, and add a gallery on the session screen. In shared sessions any member can add photos; the uploader or the admin can remove them.
- **Before photos are visible to anyone else**: image moderation on for session photos, report/block extended to cover session photos (the #757 pipeline), and account close deleting storage objects. Today it only nulls database paths and leaves both `avatars/` and `session_images/` behind, which is worth fixing on its own.
- **Session detail page**: the Strava-style activity page, evolved from the session summary.

---

## 10. Feed

The feed's own plan, with friends' sessions in it, is [`session-feed.md`](./session-feed.md). Where the two differ, that one wins.

Home: live card (while live), then **calendar**, then the **feed** below it. Feed cards show name, relative time, duration, units and SDU, drink-type icons, a photo thumbnail, a live badge, and friends who are drinking now (from `user_status`). Shared sessions get one card per session, not one per member.

The feed needs newest-first cursor pagination on the sessions endpoint, and app open shouldn't keep dumping the whole history. Card summaries are computed on the client at today's scale and can be denormalized later. The feed ships last on purpose: it only looks good once sessions have names and photos.

---

## 11. Migration and compatibility

- `schema_version: 2` on every new session. Old sessions are read through an **adapter** that turns `drinks[timestamp][key]` buckets into entries in memory. Statistics already does this conversion internally; this is the moment to have **one** unit computation instead of two.
- A **one-shot, lossless backfill** in kiroku-cli (one entry per bucket key, `source: 'phone'`), dry run first.
- **Raise `min_supported_version` BEFORE the backfill writes anything**, not after, and give the release carrying the adapter time to be adopted first. An older client totals units from `session.drinks`, which the backfill removes, so every converted session reads as zero units on it: the sessions still list, but a calendar day is only painted above zero units, so the history looks empty. Nothing is lost (the drinks are in `entries`) and the old client's writes are still safe, since a legacy write replaces the session node wholesale and the adapter reads the buckets it leaves behind. The damage is purely what the user sees, and the version floor is the only lever over binaries that are already installed: above the floor, the app replaces its whole tree with the update prompt at launch, so those users get "please update" instead of an emptied history. Observed on a pre-W1 ad-hoc build against dev after the W1 backfill (Kiroku#1664).
- Version enforcement is **client-side only** today, read from `config` on every app open and reconnect. There is no server-forced 426 in kiroku-api yet, so the floor only binds a client that reaches the config, which is every launch in practice. If a hard cutoff is ever needed, the server gate has to be built.
- **The floor cannot separate two builds in the same MAJOR.MINOR.PATCH, so the W1 release has to be a PATCH bump.** Releases are `1.0.0-NN` (a BUILD bump per release), and `Validation.cleanSemver` keeps only `major.minor.patch`, so the client compares `1.0.0` no matter which build it is. A floor of `1.0.0` therefore blocks nothing, and there is no value that blocks `1.0.0-52` while letting `1.0.0-53` through. `kiroku-cli app-version set` also refuses a prerelease floor and refuses a floor above `latest_version`, so both gates move together and both must be plain semver. Cut the release carrying the adapter as `1.0.1`, set `latest_version` and `min_supported_version` to `1.0.1`, then backfill. Verified against dev: a floor of `1.0.0` leaves a `1.0.0-52` build running, and `1.0.1` puts it on the force-update screen.
- Locking out clients that cannot update is the accepted cost of this ordering. The alternative, if it ever becomes unacceptable, is a transition window: the backfill writes `entries` and LEAVES `drinks` in place, with a second pass to drop the buckets once the floor has moved. Old clients keep working throughout, at the cost of relaxing the server check that rejects a v2 session carrying `drinks` (kiroku-api#151) and of double-storing the drinks for the length of the window.
- Server payload limits on sessions get revisited for entry-heavy sessions and photo metadata.
- The watch's Codable models change in the same PR train (the watch is an embedded target, so it ships in lockstep).
- The auto-close sweep (#1293) and its client reconciler learn about shared sessions and projections (§6).

---

## 12. Workstreams and order

There's one umbrella epic, one issue per workstream and one PR train per workstream, staged through TestFlight and internal testing. Every user-visible piece sits behind a feature flag. P added the remote override (read from server config), so a flag acts as a kill switch without a release. P is done; `POST /v1/sessions/ops` exists behind the `SESSION_OPS` flag (off) and applies only `ping` until W2.

| #   | Workstream              | Contents                                                                                                                        | Depends on                          |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| W0  | Live quick wins         | Live card on Home, elapsed timer, inline quick-add, cold-start auto-open                                                        | nothing; ship now                   |
| P   | Prerequisites           | Idempotency keys on writes, reconnect re-baseline wiring (#774), op plumbing (endpoint shell, coalescer, clock offset)          | nothing                             |
| W1  | Schema v2               | This RFC, entry model + adapter, meta fields, one unit computation, kiroku-cli backfill, payload limits                         | RFC accepted                        |
| W2  | Capture rework          | Volume/ABV presets, session timeline, editable times, retro-add, undo, per-entry edit/delete, source; **solo moves onto ops**   | W1, P                               |
| W3  | Session identity        | Names, photos end to end, visibility UI, session detail page                                                                    | W1; parallel with W2                |
| W4  | Live on the lock screen | iOS Live Activity and Android ongoing notification together, push updates, watch parity                                         | W0, push (#1640/#138)               |
| W5  | Feed                    | Feed below the calendar, newest-first pagination, friends drinking now                                                          | W3                                  |
| W6a | Shared core             | Promotion, join code/link/QR, Join screen + friendship confirmation, friend invites, entries, fan-out, projections, rebuild job | W2, invite links (#1642/#139), push |
| W6b | Rounds, claims, admin   | `add_round`, decline, claims and the claim prompt, admin ops, members can invite                                                | W6a                                 |
| W6c | Shared surfaces         | Shared live screen, feed cards, invite and round notifications, shared Live Activity updates                                    | W6b, W4, W5                         |

**Why this order:** capture fidelity compounds. Every session logged before W2 stays coarse forever, so schema and capture go first and the flashy surfaces follow. The prerequisites (P) moved ahead of W2 so solo sessions can move onto ops there, and shared sessions never have to live next to snapshot writes.

**Testing.** Shared sessions need multi-client tests: two Playwright browser contexts in one session, plus replay and idempotency unit tests in the style of the existing offline-durability tests.

---

## 13. Risks

1. **Scope.** Shared sessions alone are roughly as big as everything else combined. Flag-gated and phased it's fine; underestimated it isn't.
2. **Consent.** Other people writing into my health data is the sharpest product edge. The mitigations: decline on round drinks, the friendship confirmation (§7.3), per-member rate limits, and block checks on join.
3. **Projection drift.** A server bug makes someone's calendar wrong. Mitigation: projections are derived, and the rebuild job regenerates them.
4. **Transitional duality.** Until W2 lands, solo sessions write snapshots. Mitigation: legacy writes against shared ids are rejected (§5.6).
5. **GDPR and moderation.** Account deletion must scrub shared sessions; photos need moderation before anyone else sees them.

---

## 14. Open questions

None. The six questions raised in review were settled on 2026-09-11 and are now decisions 19 to 24 in §2.

---

## 15. Deviations

Where the code had to depart from the letter of this document. Each one is small and none changes a locked decision.

**W1 (schema v2, #1664)**

- `entries` is optional on a schema 2 session. RTDB drops an empty map, so a freshly started session arrives without the key; the type guard keys on `schema_version: 2` alone (§4.3 shows `entries` as always present).
- `name` is optional on the wire. The kiroku-cli backfill converts legacy sessions without minting names (the default is localized and the backfill has no locale to hand), a session started from the watch carries none, and since the default-name change below the app stores none for a new session either. Readers fall back to the generated default when `name` is absent; W3 fills it in for display and editing (§4.2 first showed `name` as required).
- Entries converted from legacy buckets use the deterministic id `legacy-<timestamp>-<drinkKey>` instead of a push id (§4.3), so the in-memory adapter in the app and the backfill in kiroku-cli produce identical ids for the same session, and a session converted twice is identical. New entries use push ids as specified.
- On `POST /v1/sessions/update` every entry must be the caller's own (`author_uid === target_uid === uid`). That route only ever carries a solo session (§5.6 rejects whole-session writes against shared ids), so the constraint is a safety check, not a narrowing of §4.3.

**W2 (capture rework and solo sessions onto ops, #1665)**

- **`set_times` is an op the §5.1 table does not list.** W2 has to express editing a session's start and end as an op, and the table has none: `start` and `end` are lifecycle ops, and folding a setter into them would blur what they mean. The session's **timezone** rides on the same payload, because it answers the same question (what clock those times read in) and would otherwise need a second new op for the timezone screen. It is the only op that can move a `start_time`, so it is also the only one that touches the `earliest_session_at` floor: a start that lowers the floor does so in the same batch, one that raises it recomputes from the full set, and a timezone-only change leaves the floor alone.
- **The owner's update-log entry is appended by the publisher, not folded into the op's multi-path update.** §5.2 step 3 puts the log in the same update as the data. The log entry needs the sequence number from the existing `UpdatePublisher`'s counter transaction, which cannot be known before the batch is built, and reimplementing sequencing inline would give session ops a second update-log writer next to every other route's. The data write is still one atomic multi-path update; only the log append is the separate write it already is everywhere else.
- **Ops apply only to a `schema_version: 2` session.** A legacy session's drinks live in `drinks` buckets, which have no entry ids for an op to name and which a schema 2 session must not carry alongside `entries` (kiroku-api#151). The server refuses an op against one, and the client keeps such a session on the whole-session path until the §11 backfill converts it. §5.6 reads as though every solo session moves onto ops at once; in practice the two move together, session by session, as the backfill runs.
- **`POST /v1/sessions/ops` refuses a shared session with a permission error until W6a.** The §5.1 table lists most ops as applying to shared sessions too, but nothing writes the canonical `shared_sessions` document or fans out projections yet, so applying a solo delta to a projection would silently diverge it. The refusal reads `shared: true` off the record the op would write (§4.5), which costs no extra read.
- **Permission failures answer HTTP 460 with `jsonCode: 460`**, upstream's code carried all the way up to the status line rather than a 200 with a 460 body. The app's queue decides retry-vs-drop from the HTTP status, so putting the code there is what makes a permission failure roll back cleanly and a network failure retry, which is what §5.3 asks for.
- **A live session's save diffs its meta only, never its entries.** Every entry change was already sent as its own op while the session ran, so diffing entries again at save time against a cached snapshot that may lag the queue would resend ops that already landed. An edit session, whose mutations stay local until it is saved, is diffed in full.
- **Ops carry no derived days or hours.** The app once kept a cache of them on the session, `drinksTimeParts`. It's gone from the app: hours and days are worked out when they're read ([`timezones.md`](timezones.md)).

**W3 (session identity, #1666)**

- A session photo can be removed by its **owner only**, not yet by "the uploader or the admin" (§9). The two rules are the same thing for a solo session, whose owner is its only uploader, and the distinction only becomes real with shared sessions. `POST /v1/images/session-photo/delete` gets ownership structurally rather than by a check: it reads the record under the caller's own uid, so another user's photo is simply a 404. The admin case lands with W6.
- A photo's `w` and `h` (§4.2) are **reported by the client**, bounded rather than trusted (integers, 1 to 20000). The bytes go straight from the client to the bucket through a presigned PUT, so the server never sees them and cannot measure them; the picker reports what it actually produced. The size cap already bounds what can be stored, so the risk of a wrong value is a layout bug, not a storage one.
- A photo's id is the **uuid of its stored object** (the object name without its extension), not a fresh push id (§4.2 leaves `PhotoId` unspecified). Finalize is then idempotent: a client that retries after a dropped response rewrites one record instead of adding a second photo for one object. The same reasoning as W1's deterministic legacy entry ids.
- Session photos are read through **short-lived signed urls** (`GET /v1/images/session-photos`, 15 minutes), not the public-url path avatars use. An avatar is public-read because it is shown to anyone who can see the profile; a session photo is only as visible as its session, which a permanent public url cannot express. The urls are gated on both privacy axes, the per-user gate and the session's own `visibility`, and are held in client state rather than persisted, so a viewer who loses access is re-gated on their next read.
- Naming a legacy session, or making it private, writes `name` / `visibility` onto it **without promoting it** to schema 2; promotion stays the backfill's job (§11). The server therefore validates those meta fields for legacy payloads too, not only for `schema_version: 2` ones.

**W4 (live on the lock screen, #1667)**

- The Android notification's `timeoutAfter` is an absolute deadline derived from the session's last activity, not the plain auto-close hours (§8). The server's sweep measures staleness from `max(last drink, start_time)`, so a fixed duration from the start would expire the notification during a long night that is still being logged. Each drink reposts the notification and pushes the deadline out, exactly as it pushes the sweep out.
- When the environment has no auto-close configured (no `config/auto_close_default_hours` and no per-user `auto_close_sessions_after_hours`, or an explicit `"never"`), no `timeoutAfter` is set at all. Nothing will close the session, so nothing should cap the notification; §8 assumes auto-close is always on.
- The Live Activity and the notification are **taken down when the session ends**, not ended with a summary (§8). A closed session left on the lock screen read as one still running, and the session's own page is where its summary lives.

**Default session names**

- The default name is **computed where a session is shown, not stored when it starts** (§4.2 and §9 first had the app write it into `name` at the start). A stored default was frozen in the language of the device that started the session, so a friend reading in another language saw it untranslated, and it went stale when the session's date was changed afterwards. Most sessions had no stored name anyway (the backfill and the watch write none, see W1), so every reader already carried the fallback. `name` now holds only what the user typed: the rename screen stores nothing when the default is saved as it stands, and clears a name (an empty `rename`) when the default is typed back over it.
- A session entered after the fact is named after its **weekday alone**. §9 first gave every session a weekday and a part of the day, but such a session has no time of day to read one from: its single stamp sits just after midnight, which named nearly all of them "night".
- The watch shows a name **only when the user typed one**. The phone mirrors the session to the watch as data the watch can write back, so a generated name sent along in `name` could end up stored. A session without a typed name shows its elapsed time alone there, as a watch-started session always has.
