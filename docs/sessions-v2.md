# Sessions v2 (RFC)

Tracking: epic #1661 (workstreams #1662 to #1671). Code and tests call the pieces by name: W0 live card, P prerequisites, W1 schema v2, W2 capture and ops, W3 session identity, W4 lock screen, W5 feed, W6a shared core, W6b rounds, claims and admin, W6c shared surfaces.

This is the design of drinking sessions: how drinks are captured, what a session records, how a live session is surfaced, session identity (names, photos), the feed on Home, and **communal shared sessions**. The data model and write protocol were fixed first, so every piece is compatible with shared sessions.

What's on is decided by `CONST.FEATURES` and `CONST.INTERNAL_BUILD_FEATURES`, under any remote override (`contributingGuides/FEATURE_FLAGS.md`). Ops (`SESSION_OPS`), the v2 schema (`SESSIONS_V2_SCHEMA`) and the feed (`SESSION_FEED`) are on for everyone since 1.0.5. The lock screen (`LIVE_SESSION_LOCK_SCREEN`) is on for internal test installs only. Shared sessions (`SHARED_SESSIONS`) are off in every build.

---

## 1. Goals and non-goals

**Goals**

- A session is a precise event log: every drink has its own identity, timestamp, source and optional volume/ABV.
- The live session is the first thing you see while it runs, in the app and on the lock screen.
- Sessions have identity: a name, photos, and an explicit visibility.
- Home gains a feed of sessions below the calendar.
- One shared session that several people log into, with an admin, rounds and drink attribution. This is the feature that sets Kiroku apart.
- Offline always works: nothing a user logs is ever lost, whether solo or shared.

**Non-goals (for now)**

- Extra capture fields (venue, mood, food/water, price). The model leaves room for them; none are in v2.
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

On 2026-12-27 Petr picked joined sessions over decision 2: everybody keeps their own session and the sessions are linked, with no host. See [`joined-sessions.md`](./joined-sessions.md); removing the shared model is Kiroku#2267. Until then what this document says about shared sessions describes the code behind `SHARED_SESSIONS`.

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
  name?: string; // only what the user typed; without it a generated default is shown (§9)
  visibility: 'friends' | 'private';
  start_time: number;
  end_time: number;
  ongoing: boolean;
  timezone: string;
  auto_closed?: boolean; // set by the stale-session sweep (#1293)
  caption?: string; // public, at most 300 characters (session-feed.md)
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

- `entryId` is a client-generated push id (`generatePushID`), so it's time-sortable and can be created offline. Entries converted from legacy buckets use `legacy-<timestamp>-<drinkKey>` instead, so the app's in-memory adapter and the kiroku-cli backfill produce identical ids for the same session, and a session converted twice is identical.
- The `entries` map is optional on a schema 2 session: RTDB drops an empty map, so a freshly started session arrives without it. The type guard keys on `schema_version: 2` alone.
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

Projections are derived data. An idempotent **rebuild job** (`POST /v1/jobs/rebuild-session-projections`, not scheduled) can regenerate any projection from the shared document, so a server bug makes a calendar wrong until the next rebuild, never corrupt.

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

| Op                                                                   | Who                                                     | Offline?        | Notes                                                                                   |
| -------------------------------------------------------------------- | ------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------- |
| `add_entry`                                                          | any active member (solo: owner)                         | yes             | `target_uid` = self, or `'unclaimed'`                                                   |
| `edit_entry`, `delete_entry`                                         | the entry's author or target; the admin can also delete | yes             | delete writes a tombstone                                                               |
| `add_round`                                                          | any active member                                       | yes, optimistic | client pre-generates one `entryId` per target from its membership snapshot; replay-safe |
| `remove_round`                                                       | who poured it                                           | yes             | joined sessions only ([`joined-sessions.md`](./joined-sessions.md))                     |
| `decline_entry`                                                      | the entry's target                                      | yes             | the drink goes back to `'unclaimed'` with `declined: true`                              |
| `claim_entry`                                                        | any active member                                       | yes, optimistic | compare-and-set on `target_uid === 'unclaimed'`; a lost race rolls back                 |
| `set_note`, `set_caption`, `set_blackout`, `set_visibility`          | the member, on their own projection                     | yes             |                                                                                         |
| `set_times`                                                          | solo: owner; shared: admin                              | yes             | start, end and timezone together; see below                                             |
| `rename`                                                             | solo: owner; shared: admin                              | queued          | re-validated at apply time                                                              |
| `close`, `remove_member`, `transfer_admin`, `set_members_can_invite` | admin                                                   | queued          | re-validated at apply time; can bounce with a permission error                          |
| `leave`                                                              | any active member                                       | yes             | the admin must transfer first, or the server hands admin to the longest-standing member |
| `delete_copy`                                                        | anyone holding a copy of a shared session               | yes             | leaves, removes their own drinks and photos, deletes their copy                         |
| `start`, `end` (solo)                                                | owner                                                   | yes             | solo lifecycle, the start and save flows expressed as ops                               |

`set_times` is the only op that can move a `start_time`, so it's the only one that touches the `earliest_session_at` floor: a start that lowers the floor does so in the same batch, one that raises it recomputes from the full set, and a timezone-only change leaves the floor alone. The timezone rides on it because it answers the same question (what clock those times read in). It isn't folded into `start` or `end`, which are lifecycle ops.

Photos aren't ops: they go through `/v1/images/*` (§9). Creating a join code, inviting, joining and answering an invite aren't ops either: they're routes under `/v1/shared-sessions`, online only by design (§7). Ops carry no derived days or hours; those are worked out when read ([`timezones.md`](timezones.md)).

### 5.2 Server apply

`POST /v1/sessions/ops`. For each op the server:

1. Checks `opId`. If it was already applied, it answers success with the same result. The queue **will** replay requests. Every queued write carries one stable idempotency key that survives retries and restarts, and the server answers a replay from a per-user key record with a 7-day TTL.
2. Validates membership and role **against current state**, not the state the client saw.
3. Applies the op as **one RTDB multi-path update**: the entry or meta change and every affected member's projection. The update-log entry is a separate write by `UpdatePublisher`, because it needs the sequence number from that publisher's counter transaction and a second update-log writer isn't wanted.
4. Publishes over the **existing per-user Pusher channels**. No per-session data channel is needed: each client keeps one sequenced stream, and the per-member update log (500 entries) with `lastUpdateID` cursors gives shared sessions catch-up replay.

Ops apply only to a `schema_version: 2` session. A legacy session's drinks have no ids for an op to name, so the server refuses an op against one and the client keeps such a session on the whole-session path until the backfill converts it (§11). `set_caption` is the exception: it writes its one field on a legacy session too. On a shared session (the caller's record has `shared: true`, §4.5) the op goes to the shared document.

At 40 members one entry touches about 80 paths (projection and update log per member), which is well inside RTDB's multi-path limits. Per-member rate limits on ops keep a runaway client from fanning out.

A per-session presence channel ("Petr is pouring one") is a later nice-to-have, for ephemeral state only.

### 5.3 Client

Each op goes through `API.write` with the three buckets: optimistic data (instant UI, my pending entries count in my own stats), success data, and failure data. It's queued in `SequentialQueue`, which survives restarts and never drops transient failures. The queue's conflict-resolver hook becomes the **op coalescer**, for example folding a burst of taps, or an edit right after an add, into one request, as upstream does for comment edits.

Permission failures (a stale admin action from an offline ex-admin) take a **different failure path from network errors**, so they roll back cleanly instead of leaving an error the user can't dismiss. The server answers them with HTTP 460 and `jsonCode: 460`, upstream's code carried to the status line, because the queue decides retry or drop from the HTTP status.

Saving a live session diffs its meta only, never its entries: every entry change already went as its own op, and a diff against a cached snapshot that lags the queue would resend ops that landed. An edit session, whose changes stay local until it's saved, is diffed in full.

### 5.4 Destructive membership changes

`remove_member` and `leave` are applied optimistically only as an annotation (pending removal) and committed in success data. That way a concurrent read can't bring back a half-removed member. The pattern is copied as-is from upstream.

### 5.5 Clocks

A phone that's ten minutes off would scramble a shared timeline. The client keeps a server-time offset from API responses (`DateUtils.getServerTime`) and writes `ts` in corrected time. The server stamps `created_at` itself and never trusts client time for ordering decisions like the late-entry rule.

### 5.6 Solo sessions write ops too

Solo sessions use the same op protocol, so there's one write path for both, and two writers (the watch and the phone) can't clobber each other's drinks.

The whole-session write path (`POST /v1/sessions/update`, a whole-object upsert) **must stay**:

- `SESSION_OPS` is a kill switch (`config/feature_flags/SESSION_OPS = false`), and turning it off puts every write on this path. So `ONGOING_SESSION_SYNC`, `UNSYNCED_SESSION_WRITES` and `resendUnsyncedSessionWrites` stay with it.
- Legacy sessions and older app versions write through it.

On it, the server:

- answers 460 to a write aimed at a shared session, so an old client can't overwrite a projection
- requires every entry to be the caller's own (`author_uid === target_uid === uid`)
- strips `drinks` from a schema 2 save
- converts a legacy save over a stored schema 2 session and merges it by entry id, so a stale cached copy isn't stuck in the queue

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
| Stale ongoing session (#1293 auto-close)         | Staleness uses the **last activity of any member**, against the admin's threshold. Only the sweep or the admin closes a shared session.                                                                               |

The auto-close sweep stays off unless an auto-close threshold is configured (`config/auto_close_default_hours`, or the user's own).

---

## 7. Invites and joining

Joining builds on the personal friend invite links (`app.kiroku.cz/add/<code>`, `PendingFriendInviteGuard`) and on push notifications.

### 7.1 One code per live session

Each shared-capable live session gets **one short code**, for example `K7QX2M`: 6 characters from an alphabet without look-alikes (no `0/O`, `1/I/L`). The same code powers:

- the **link** `app.kiroku.cz/s/<code>`
- the **QR code** of that link
- **manual entry** on a "Join session" screen

Six characters are enough because the code is short-lived: it dies when the session ends, the admin can reset it, and joins are rate-limited. Personal friend codes are 10 characters because they live forever.

### 7.2 The ways in

| Situation                        | Flow                                                                                                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same table, has the app          | Host taps **Invite** on the live screen: a big QR code, the short code under it, and a "Share link" button. Guest scans with the system camera; the universal link opens the Join screen.                            |
| Same table, no app yet           | Same scan. The web preview shows the session and the store buttons. After installing, the guest scans again or types the short code. Links don't survive an install, and this covers that without a third-party SDK. |
| Not there yet (a friend)         | Pick friends from a list. They get a push ("Petr invited you to Friday at U Fleků") and a card on Home, and can accept or decline.                                                                                   |
| Signed out when opening the link | The code is stashed and the Join screen reopens after sign-in and onboarding: `PendingFriendInviteGuard` generalized to both kinds of invite.                                                                        |
| No signal (the bar basement)     | Joining needs a connection. Meanwhile, drinks for the newcomer are logged as **unclaimed**; they claim them once they're in (§7.4).                                                                                  |

"Members can invite" is on by default, so whoever is holding a phone can show the QR code. The admin can turn it off, reset the code, and remove members.

### 7.3 The Join screen and the friendship confirmation

The Join screen shows a preview: session name, host, member count, how long it's been live. The preview uses public fields only (the same ones a friend invite link exposes).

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

The Join screen offers **"Move your 3 drinks into this session"** (the drinks become entries of the shared session, attributed to you, and your solo session is removed) or **"Keep separate"** (your solo session stays live). Moving is refused when the solo session has photos.

### 7.6 Guardrails

- The 40-member cap is enforced on the server.
- A block in either direction between the joiner and **any** active member gets the same neutral refusal a friend invite uses, so nobody learns who blocked whom.
- Joins and code lookups are rate-limited per user and per IP.
- Session names go through the profanity filter, in the app.
- The invite push is the `session_invite` notification type, with its own opt-out.
- A removed member can't rejoin by code.

---

## 8. Live-first UX

**In-app.** While a session is live, Home shows a live card above the calendar (`LiveSessionCard`): elapsed timer, total units and one-tap adds. On a **cold start with a live session, the app opens straight into it** (cold start only, so checking stats mid-session doesn't get hijacked).

**Lock screen (iOS and Android together, `LIVE_SESSION_LOCK_SCREEN`).**

- **iOS**: a WidgetKit extension with a Live Activity and the Dynamic Island. A bridge module starts it with the session and updates it per drink. The timer renders natively (`Text(timerInterval:)`).
- **Android**: an ongoing notification (its own channel, a chronometer, tap-through via the live deep link). Its `timeoutAfter` is a deadline counted from the session's last activity, `max(last drink, start_time)`, the same way the server's sweep measures staleness, so each drink pushes both out. A fixed duration from the start would expire it during a long night that's still being logged. With no auto-close configured (or set to "never") there's no timeout.
- Both are **taken down when the session ends**, with no summary: a closed session left on the lock screen read as one still running.
- Watch: shows the elapsed time, and the name only when the user typed one. The phone mirrors the session to the watch as data the watch can write back, so a generated name sent along could end up stored.

Not built: "+1" buttons via App Intents (iOS 17+, a stretch goal), and **push updates for shared sessions**. Other members' drinks change your totals while your app is in the background, so the Live Activity can't only update when you log something. The app already registers the Live Activity push token with the server, but nothing sends updates yet. Solo sessions don't need this.

---

## 9. Session identity

- **Name**: every session reads as named. Until the user names one, it shows a generated default, in the viewer's language and the session's own timezone, built from when the session started (`SessionName.ts`):

  - A session with a real start time gets its weekday and the part of the day it started in: "Friday evening", "Páteční večer". The parts are morning (from 06:00), lunchtime (11:00), afternoon (14:00), evening (17:00) and night (22:00). The hours before 06:00 count to the night before, so a session started on Saturday at 01:00 is "Friday night". Where the owner's day starts at another hour, the night lasts until that hour ([`day-boundary.md`](./day-boundary.md), §6). Only the start counts; a live session is often left running into the next day, so its end says little.
  - A session entered after the fact has a day but no time of day (its start and end are one stamp, set from the picked date, just after midnight). It gets the weekday alone: "Friday", "Pátek". It keeps the calendar day it was entered for, with no step back.

  The default is worked out wherever the session is shown and is **never stored**; `name` holds only what the user typed. A stored default would be frozen in the language of the device that started the session, and would go stale when the session's date is changed. Readers must cope with a missing `name`: the backfill and the watch write none. Renaming is one tap from the session screen and from the session page; saving the default as it stands stores nothing, and typing it back over a name clears it (an empty `rename`). The admin renames shared sessions.

- **Photos**: a gallery on the session screen. Only the owner can add or remove them; the server refuses photo writes on a shared session (409). Planned for shared sessions: any member can add photos; the uploader or the admin can remove them.
  - A photo's id is the **uuid of its stored object**, so a retried finalize rewrites one record instead of adding a second.
  - `w` and `h` are **reported by the client** and only bounded (1 to 20000): the bytes go straight to the bucket through a presigned PUT, so the server can't measure them. A wrong value is a layout bug.
  - Photos are read through **short-lived signed urls** (`GET /v1/images/session-photos`, 15 minutes), not the public urls avatars use: a session photo is only as visible as its session. The urls are gated on both the user's privacy settings and the session's `visibility`, and are never persisted, so a viewer who loses access is re-gated on the next read.
  - Feed cards use a smaller copy ([`session-photo-card-size.md`](./session-photo-card-size.md)).
  - Image moderation and reporting cover session photos, and closing an account deletes the stored files.
- **Legacy sessions**: naming one or making it private writes `name` or `visibility` onto it without promoting it to schema 2, so the server validates those fields on legacy payloads too.
- **Session detail page**: the Strava-style activity page, evolved from the session summary.

---

## 10. Feed

The feed is specified in [`session-feed.md`](./session-feed.md). It sits on Home below the calendar, under the live card while a session is live.

It rides on newest-first cursor pagination of the sessions endpoint, and app open no longer ships the whole history: it takes a `sessionsFrom` floor (`SessionWindow.ts`), and the calendar and the feed widen it on demand. Neither depends on `SESSION_FEED`.

---

## 11. Migration and compatibility

- Stored data holds **both shapes**. Legacy sessions (`drinks[timestamp][key]` buckets) are read through an **adapter** (`src/libs/SessionEntries`) that turns them into entries in memory, with one unit computation for both. The kiroku-cli backfill (`oneoff backfill-sessions-v2`, lossless, one entry per bucket key, `source: 'phone'`, dry run first) converts them.
- **The write shape follows the stored session, not the flag.** A schema 2 session is edited as `entries` even where the flags are off, and a legacy one stays legacy until the backfill converts it. So schema 2 doesn't mean the capture UI is on (`useShouldShowCaptureUI` checks both).
- **Raise `min_supported_version` BEFORE a backfill writes anything.** A client from before W1 totals units from `session.drinks`, which the backfill removes, so every converted session reads as zero units on it: the sessions still list, but a calendar day is only painted above zero units, so the history looks empty. Nothing is lost (the drinks are in `entries`) and the old client's writes are still safe. The floor is the only lever over binaries already installed: below it, the app replaces its whole tree with the update prompt at launch.
- Version enforcement is **client-side only**, read from `config` on every app open and reconnect. kiroku-api has no server-forced 426, so the floor only binds a client that reaches the config, which is every launch in practice. A hard cutoff would need a server gate to be built.
- **The floor can't separate two builds of the same MAJOR.MINOR.PATCH.** `Validation.cleanSemver` drops the build number, so a release that has to be told apart needs a PATCH bump. `kiroku-cli` also refuses a prerelease floor and a floor above `latest_version`, so both move together.
- Locking out clients that can't update is the accepted cost of this ordering. The alternative, if that ever becomes unacceptable, is a transition window: the backfill writes `entries` and leaves `drinks` in place, and a second pass drops them once the floor has moved. It means relaxing the server's handling of a v2 session carrying `drinks`, and storing drinks twice meanwhile.
- The watch ships in lockstep (an embedded target), so its Codable models change with the app's.
