# Notifications

A bell in the top right of Home, and behind it one list of what friends and Kiroku itself have to tell you: a friend request, an invite to a session, a request accepted, news about the app.

**State:** built, behind the flag `NOTIFICATION_BELL`, which is off everywhere by default (§4.6). What was decided during the build and still needs Petr's word is in §8.

Before this: push notifications for three events (a friend request, a request accepted, an invite to a shared session), each with a switch in Settings > Notifications. A push was sent and forgotten. Nothing was stored, so there was no history and nothing to list. The only count of things waiting for you was the Friends tab's count of pending requests. The web app has no push at all.

---

## 1. Decisions

| #   | Decision                   | Choice                                                                                                                                                                                     |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| N1  | Where it lives             | **A bell in the top right of Home's header.** It opens a full screen with the list.                                                                                                        |
| N2  | The mark on the bell       | **A number**, in the look of the Friends tab's count. Not a dot.                                                                                                                           |
| N3  | The list                   | **One list.** No tabs by kind.                                                                                                                                                             |
| N4  | What a notification is     | **A stored record.** A push is one way of delivering it, behind the switches that exist. The list is the other, and it's always on.                                                        |
| N5  | What the number counts     | **What arrived since you last opened the list.** Opening the list clears it. The "last opened" time is kept on the server, so a phone and the web agree.                                   |
| N6  | Things that need an answer | **They come from the pending data the app already holds** (friend requests, session invites), so a row disappears wherever you answer it, and never asks for something already dealt with. |
| N7  | What goes in               | **Friends, sessions, and Kiroku itself** (§2).                                                                                                                                             |
| N8  | What stays out             | **Nothing that nudges towards drinking.** No "your friend started drinking", no reminders to log, no marketing. Both stores forbid encouraging excessive drinking.                         |
| N9  | News from Kiroku           | **In the list only, never as a push.**                                                                                                                                                     |
| N10 | What's already there       | **The Friends tab's count and Home's invite card stay.** The bell is where you learn that something happened; those are where you act on it.                                               |
| N11 | Logging                    | **Stays first.** The bell is in the header. The start button and the live card don't move, and the list never opens by itself.                                                             |

N1, N2 and N3 are Petr's (2026-12-22). The rest are proposals that stand unless he changes them.

---

## 2. What goes in the list

| Kind                      | Group    | Needs an answer    | Push today | A tap on the row opens  |
| ------------------------- | -------- | ------------------ | ---------- | ----------------------- |
| `friend_request_received` | Friends  | Accept, or decline | yes        | their profile           |
| `friend_request_accepted` | Friends  | no                 | yes        | their profile           |
| `friend_via_invite_link`  | Friends  | no                 | no         | their profile           |
| `session_invite`          | Sessions | Join, or decline   | yes        | the invite screen       |
| `joined_invite`           | Sessions | Join, or decline   | yes        | the invite screen       |
| `session_auto_closed`     | Kiroku   | no                 | no         | that session's summary  |
| `group_invite`            | Groups   | Join, or decline   | yes        | the group's join screen |
| `group_member_joined`     | Groups   | no                 | no         | the group               |
| `group_role_changed`      | Groups   | no                 | no         | the group               |
| `announcement`            | Kiroku   | no                 | no (N9)    | its link, if it has one |

- The first, second and fourth existed as pushes and keep their type names.
- `friend_via_invite_link` is new: when somebody becomes your friend through your invite link. Nobody was told before.
- `session_auto_closed` is new: a session that was left running and got closed for you. In a shared session every active member is told. Deleting the session takes the row away.
- `announcement` is new: something Petr writes, such as what a new version brings. Maintenance, a forced update and new terms keep their own blocking screens. They're not list material.
- Session invites exist only where shared sessions do (`SHARED_SESSIONS`).
- The profile that a waiting friend request opens has Accept and Decline too, the same as the row's. Accepting turns it into a friend's profile on the spot, and declining leaves you on it without the buttons.

The drawings also show a thank-you for a tip and a welcome line. They're examples of what a Kiroku row can say, not part of the first build.

Later kinds are in §7.

---

## 3. How it behaves

### 3.1 The bell

- It shows on Home only.
- The number is how many notifications arrived since the list was last opened. Nothing new means no number, just the bell.
- It counts what the app holds. That's the newest 20 when the app opens, plus whatever arrives while it runs. Somebody with 35 new ones sees 20, and the rest turn up under "New" as they scroll.
- A pending request you've already seen doesn't count again. It stays in the list until it's answered (§3.2).
- The number and the list follow the same rules, so the bell never counts a row the list doesn't show: nothing from a blocked person, of a type this version doesn't know, behind a flag that's off, past its end date or meant for a newer version.
- Tapping the bell opens the list. That's the moment the number clears.
- Tapping a push opens what it opens today, not the list. It doesn't clear the number.
- The app icon's badge isn't part of this. iOS clears it each time the app comes to the front, as today.

### 3.2 The list

Three sections, top to bottom. A section with nothing in it isn't drawn, and neither is its label.

1. **Waiting for you**: friend requests and session invites that haven't been answered. Each row has its buttons, and they do what the same buttons do elsewhere in the app: Accept and decline for a request, Join and decline for an invite. Join opens the invite screen, as Home's invite card does.
2. **New**: what arrived since the list was last opened.
3. **Earlier**: the rest, newest first. When this is the only section it has no label.

- "New" is fixed when the list opens and stays put while it's on screen. On the next visit those rows are under "Earlier".
- A request or invite appears under "Waiting for you" and nowhere else. Once it's answered, withdrawn or over, it's gone from the list.
- A request that was pending before this feature existed has no record (§4.1). It still shows, because the row comes from the pending data. That's why waiting rows show no time.
- Friend requests are ordered newest first.
- Accept and decline ignore presses for 400 ms after the waiting rows change, or an error line under one of them comes or goes. A row that leaves puts the next one's buttons under the finger, and a double tap would answer both.
- A row about a session opens it only while the app holds that session. Otherwise it opens nothing.
- A row whose person has since been blocked isn't shown. The server doesn't take rows back after a block. When somebody closes their account, it takes their rows out of the lists of their friends and of anyone with a request pending. A former friend can keep one, and it says "Someone".
- **A missing profile never hides a row.** While it's being fetched the row is a placeholder. If it can't be had, the row says "Someone", and an ordinary row that would have opened that profile opens nothing.
- Offline shows what was loaded last. The buttons follow the rules of the actions behind them: Join only opens the invite screen, so it works. Answering a friend request is sent once the phone is back online, as in the Friends tab. Only declining an invite needs the server, so that button is off.
- Every opening reads the newest page in the background, and so does pull to refresh. Older pages load as you scroll.
- **A page that fails stops there.** Scrolling doesn't ask again by itself. The end of the list shows a Refresh button. If the very first read fails and there's nothing else to show, the whole screen says so, with the same button.
- Back from a profile, an invite or a session that a row opened returns to the list. News that links to one of the tabs closes the list and goes there.
- Reading the newest page again drops older pages that were loaded before, and they load again as you scroll.

---

## 4. Contract

The server side lives in `kiroku-api`.

### 4.1 The record

One record per notification, per person who receives it:

```ts
type NotificationRecord = {
  /** Sorts by time, newest last */
  id: string;
  type: NotificationType;
  /** `<type>:<what it's about>`, for example `session_invite:<session id>` */
  key: string;
  /** When it happened (ms) */
  created_at: number;
  /** Who did it. Absent for Kiroku's own. */
  actor_id?: string;
  /** Where a tap goes, in the form a push already carries */
  path?: string;
  /** What the text needs beyond the actor, for example a session's name */
  params?: Record<string, string>;
};
```

- **One function writes it.** Everything that sends a push today calls the same function, which writes the record first and then hands over to the existing push sender. The record is written whatever the push switches say. Blocks and bans apply to both.
- **The app builds the text** from `type`, the actor's profile and `params`, in the app's language. The push keeps its server-built text. An announcement is the exception (§4.4).
- **A record is never the source for a pending request.** It gives the waiting row its place in the count and nothing else (N6).
- **The same thing twice is one row.** A record with the same `key` replaces the older one and counts as new again. Sending a friend request that's still pending a second time doesn't notify again.
- **The `key` ties a waiting row to its record**, which is how the row gets its place in the count.
- **An app that doesn't know a type skips it.** The server can ship a new kind first.
- **Kept**: the newest 100 per person, and nothing older than 90 days. Closing an account deletes its list.

### 4.2 Reading

`GET /v1/notifications?limit=&before=`, in the shape of `GET /v1/feed`: `limit` 1 to 50 with a default of 20, `before` the opaque `next_cursor` of the previous page. The answer is an update of the Onyx key `notifications`:

```ts
type NotificationsData = {
  /** By id. A map, so it has no order of its own. */
  items: Record<string, NotificationRecord>;
  /** `before` for the next page. Absent or null at the end. */
  next_cursor?: string | null;
  /** When the list was last opened (ms). Absent means never. */
  seen_at?: number;
};
```

- App open carries the newest page and `seen_at`, so the bell is right at launch without a second request.
- A new record reaches a running app over the user's own channel, as every other server change does.
- The newest page replaces the value, later pages merge into it, so items and cursor always belong together.
- What came live while the newest page was loading is kept if it's newer than everything on the page. App open's answer doesn't do this, so such a record can be missing until the list is next opened.
- The number on the bell is counted in the app: records and announcements newer than the last time the list was seen (§4.3).
- A server without these routes answers 404. The app takes that as an empty list: a bell without a number, and whatever is waiting for an answer.

### 4.3 Seen

`POST /v1/notifications/seen` with `{seenAt}`. The server keeps the later of the stored value and the new one, so it never moves back.

- **`seenAt` is the `created_at` of the newest item the app holds**, not the device's clock. A wrong clock can't hide what comes next.
- The app sends it while the list is really in front of someone: the screen is focused, and the app or tab is visible. What arrives meanwhile goes under "New" and is seen at once.
- The device keeps its own copy (`notificationsSeenAt`, per account) and the later of the two counts, so the number clears at once, offline too.
- **It never goes through the write queue.** The drinks people log go through that queue, and an error on something this small mustn't hold them up. If the call fails, it's sent again at the next visit to the list, and once when the app opens or comes back online.

### 4.4 Announcements

Stored once, not once per person, and merged into each person's list when it's read.

```ts
type Announcement = {
  id: string;
  created_at: number;
  /** After this it's no longer shown */
  expires_at?: number;
  /** Both languages, because the app can't know the text ahead of time */
  text: {en: string; cs: string};
  path?: string;
  /** Only for these app versions and up */
  min_version?: string;
};
```

- It's shown to accounts that existed when it was published. A new account doesn't open to old news.
- It arrives the next time the app opens or the list is refreshed, not live.
- It can arrive already seen, if something newer reached the list and was seen before the app next asked. That's rare, and it's still in the list.
- Petr publishes one through the admin API, and can take it back. There's no command in `kiroku-cli` or form in the admin web yet.
- No push (N9).

### 4.5 Settings

The push switches stay as they are. The list has no switch.

### 4.6 The flag

Everything the user would notice sits behind `NOTIFICATION_BELL`, off by default, for internal builds too. The one exception is the colour of `CountBadge`'s digits (§6.1). The API goes to production before the flag is turned on for anyone, and writes records from that day, so the list isn't empty when it is.

### 4.7 Adding a kind

On the server, a name and an entry in the registry, and a call to `emit` after the write it reports. In the app, the same name in `CONST.NOTIFICATIONS.TYPE`, an entry in `src/libs/NotificationCenter/definitions.ts` (whose photo, the text, where a tap goes, which flag) and its texts. A kind that asks for an answer also gets a hook in `src/hooks/useWaitingNotifications/`. The bell, the list, the count, paging and "seen" work off those definitions.

---

## 5. Where it lives

| Piece                                  | Where                                                                 |
| -------------------------------------- | --------------------------------------------------------------------- |
| Bell and rows                          | `src/components/NotificationCenter/`, in `src/screens/HomeScreen.tsx` |
| List                                   | `src/screens/NotificationCenterScreen.tsx`, route `notifications`     |
| Kinds, the count, the order, the time  | `src/libs/NotificationCenter/`                                        |
| Rows that wait for an answer           | `src/hooks/useWaitingNotifications/`                                  |
| Reading and "seen"                     | `src/libs/actions/NotificationCenter.ts`                              |
| Web E2E                                | `e2e/web/tests/notifications.spec.ts`                                 |
| Records, routes, announcements, pushes | `kiroku-api`: `src/lib/notifications/`                                |

To turn it on: `kiroku-api` in production first, then the flag.

---

## 6. Look

Petr picked the number over a dot, and one list over tabs, on 2026-12-22 from finished drawings. The drawings are on [the design canvas](https://claude.ai/artifact/UkUeC4TCGzoGaxHjAg3RrS) (private to Petr). The reference pictures the build gets compared against are kept outside the repo. This section is meant to be enough without either.

**Proposal** marks what the drawings show but Petr wasn't asked about.

Sizes are in points on a 393 wide screen, and type is size/line height. Colours are theme names.

### 6.1 The bell

Home's header keeps its 72 height, its line underneath, and the photo and name on the left. The bell is the only new thing in it.

| Part            | Value                                                                                 |
| --------------- | ------------------------------------------------------------------------------------- |
| Touch target    | 44 x 44, centred vertically, 8 from the right edge                                    |
| Glyph           | `assets/images/bell.svg` at 24, `theme.icon`, centred in the target                   |
| Number          | `CountBadge`: 18 high, at least 18 wide, 4 at the sides, 11 bold                      |
| Number, colours | `theme.success` behind, `theme.textOnBrand` for the digits, a 2 ring in `theme.appBG` |
| Number, place   | top 6 inside the target, its right edge on the target's right edge                    |
| Nothing new     | no number                                                                             |
| Screen reader   | "Notifications, 3 new"; "Notifications" when there's nothing new                      |

- The glyph is narrower than its box, so it ends 20 from the screen's edge, the same as the photo on the left.
- A wider number grows to the left, over the bell, and stays on screen.
- **`CountBadge` changes.** It drew its digits in `theme.textLight`, which is hard to read on yellow. The picked look uses `theme.textOnBrand`, the Join button's dark text. The Friends tab's count changes with it. (**Proposal**: it's in every drawing, but he wasn't asked.)
- **Yellow, not red.** Red already means "live" on the live card.
- "99+" covers most of the bell. Counts that high are unlikely: the app starts from 20 at most (§3.1). A lower cap such as "9+" would avoid it. (**Proposal**: keep `CountBadge`'s 99.)

### 6.2 The list screen

A screen pushed over Home, without the tab bar. `HeaderWithBackButton` with the title.

| Part          | Value                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Section label | as `FriendListSectionHeader`: at least 36 high, 16 at the sides, 6 under the text, 13 bold, `theme.icon` |
| Label text    | "Waiting for you · 2", "New · 2", "Earlier"                                                              |
| Row           | at least 72 high, 8 above and below, 16 at the sides, everything centred vertically                      |
| Photo         | 52 round, then 14 to the text                                                                            |
| Name          | 15/20 bold, `theme.text`, one line, cut with an ellipsis                                                 |
| Time          | 13/18, `theme.icon`, at the right end of the name's line, 8 from the name                                |
| Second line   | 13/18, 3 under the name, two lines at most                                                               |

The rows are the Friends tab's rows: the same photo, name and second line, at the same sizes.

### 6.3 Rows

- **The second line's colour says how fresh it is**: `theme.textSupporting` under "Waiting for you" and "New", `theme.icon` under "Earlier". The Friends tab does the same for friends who are drinking now and those who aren't.
- **A waiting row** ends in two buttons and shows no time. They're the pair from Home's invite card: a round decline (28, `theme.buttonDefaultBG`, a 12 close mark in `theme.icon`), then the small yellow button (28 high, 12 at the sides, 11 bold), each 8 from what's before it. The yellow one says "Join" or "Accept".
- **A row from the app** is named "Kiroku". Its photo is a white 52 circle with `assets/images/app-logo.svg` at 60 in the middle, and in light a 1 inner line in `theme.border`.
- **Somebody without a photo** gets the app's usual silhouette.
- **No icons** in the second line. Every row reads the same way: who, then what.
- **Time** is short: "35 min", "3 h", "Yesterday", then a weekday ("Sat"), then a date ("14 Dec"). Never less than "1 min". Hours go up to 23. A date from another year says the year.
- **Screen readers** hear what a button does and who is asking: "Accept the friend request, Kuba".

### 6.4 Nothing yet

The bell glyph at 36 in `theme.icon`. 16 under it "Nothing here yet" at 17/22 bold. 6 under that one sentence at 15/20 in `theme.icon`. All centred with 44 at the sides, and sitting above the middle of the screen (132 of room under it).

### 6.5 Texts

All of it is a **proposal**. The Czech follows the wording of today's pushes where there is one.

| Where                     | English                                                                  | Czech                                                                     |
| ------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Title                     | Notifications                                                            | Oznámení                                                                  |
| Sections                  | Waiting for you · New · Earlier                                          | Čeká na vás · Nové · Dříve                                                |
| Buttons                   | Join · Accept                                                            | Připojit se · Přijmout                                                    |
| `session_invite`          | Invited you to Pivo u Kuby                                               | Zve vás do relace Pivo u Kuby                                             |
| `joined_invite`           | the same                                                                 | the same                                                                  |
| `friend_request_received` | Wants to be friends                                                      | Chce se s vámi přátelit                                                   |
| `friend_request_accepted` | Accepted your friend request                                             | Žádost o přátelství přijata                                               |
| `friend_via_invite_link`  | Became your friend through your invite link                              | Jste přátelé díky vašemu zvacímu odkazu                                   |
| `session_auto_closed`     | Your session Friday night was still open, so we closed it.               | Vaše relace Páteční večer zůstala otevřená, tak jsme ji ukončili.         |
| Time                      | 35 min · 3 h · Yesterday · Sat · 14 Dec                                  | 35 min · 3 h · Včera · So · 14. 12.                                       |
| Nothing yet               | Nothing here yet                                                         | Zatím tu nic není                                                         |
| Nothing yet, the sentence | Friend requests, session invites and news from Kiroku will show up here. | Objeví se tu žádosti o přátelství, pozvánky do relací a novinky z Kiroku. |

The Czech lines avoid a verb that needs the person's gender, as the pushes do.

### 6.6 What wasn't picked

- **A dot on the bell.** Calmer, but it can't tell one new thing from ten.
- **Tabs by kind** (All, Friends, Kiroku). They cost 48 of height, and most days two of the three would be empty.

### 6.7 What isn't drawn

Built the way the rest of the app does it:

- A row being pressed, and a button while its request is on the way.
- The list while it loads for the first time, when it can't be loaded, and offline with nothing loaded.
- A row that opens nothing when tapped, such as an announcement without a link.
- The Refresh button at the end of a list whose next page failed.
- "Someone", for a profile that can't be had.

---

## 7. Later

- **Rounds and claims** in a shared session (Sessions v2, W6c).
- **Reactions and comments** on a session, when the feed gets them ([`session-feed.md`](./session-feed.md), §7). Several people reacting to one session should become one row, not five.
- **A number on the app's icon.**
- **A push for news**, if it turns out people miss it in the list.
- **Tabs or filters**, when the list regularly holds more than a screen of new rows.
- **Push on the web.**
- **A command in `kiroku-cli` for publishing news**, then perhaps a form in the admin web.
- **News that arrives live** instead of at the next opening.

---

## 8. Decisions for Petr to confirm

Made during the build on 2026-12-23, where this document was silent or something better turned up. Each stands unless he changes it.

**Different from what this document said before**

| Decision                                                                       | Why                                                                                                                                                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A row never disappears because a profile is missing. It says "Someone" (§3.2). | The bell counted such rows and the list hid them, so it could say 1 over an empty list. The server now removes most rows of closed accounts, so "Someone" should be rare. |
| "Seen" doesn't wait in the write queue while offline (§4.3).                   | That queue carries logged drinks. An error on "seen" would have held them up.                                                                                             |

**What people see**

| Decision                                                                                                          | Why                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `CountBadge` has dark digits everywhere, so the Friends tab's count changes too, with the flag off as well.       | One badge, one look, and dark on yellow is easier to read. It's in every drawing.                                                      |
| The number counts the newest 20 at most when the app opens, and more only as they arrive. "99+" stays as the cap. | An exact number would need a count from the server on every opening. The difference shows only to somebody with more than 20 new ones. |
| The same thing twice is one row, back at the top and new again.                                                   | Two rows about one session or one person say nothing more.                                                                             |
| Every active member of a shared session is told when it's closed for them.                                        | It ended for all of them.                                                                                                              |
| Offline, every button works except declining an invite.                                                           | Each button does what it does on Home and in the Friends tab.                                                                          |
| The buttons pause for 400 ms after a waiting row comes or goes.                                                   | A double tap on decline removed two people's requests, with no undo.                                                                   |
| A failed page waits for a tap on Refresh.                                                                         | Asking again by itself sent dozens of requests in a second.                                                                            |
| Somebody you got a notification from can block you, and the row stays, as "Someone" once their profile is gone.   | It was true when it was sent. Clearing it would mean two more reads and a write with every block.                                      |
| The supporter badge isn't shown next to names here.                                                               | It isn't in the drawings.                                                                                                              |

**News from Kiroku**

| Decision                                   | Why                                                            |
| ------------------------------------------ | -------------------------------------------------------------- |
| Published through the admin API only.      | A command means a change in a third repo, and can follow.      |
| It arrives at the next opening or refresh. | Nothing in it is urgent, and it keeps publishing to one write. |

**Rollout**

| Decision                                                                 | Why                                                 |
| ------------------------------------------------------------------------ | --------------------------------------------------- |
| The flag is off for internal builds too, until the API is in production. | Before that, the bell opens a list with no history. |
