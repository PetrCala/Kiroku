# Notifications

A bell in the top right of Home, and behind it one list of what friends and Kiroku itself have to tell you: a friend request, an invite to a session, a request accepted, news about the app.

What exists today: push notifications for three events (a friend request, a request accepted, an invite to a shared session), each with a switch in Settings > Notifications. A push is sent and forgotten. Nothing is stored, so there's no history and nothing to list. The only count of things waiting for you is the Friends tab's count of pending requests. Home's top right is empty. The web app has no push at all.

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

| Kind                      | Group    | Needs an answer    | Push today | A tap on the row opens |
| ------------------------- | -------- | ------------------ | ---------- | ---------------------- |
| `friend_request_received` | Friends  | Accept, or decline | yes        | their profile          |
| `friend_request_accepted` | Friends  | no                 | yes        | their profile          |
| `friend_via_invite_link`  | Friends  | no                 | no         | their profile          |
| `session_invite`          | Sessions | Join, or decline   | yes        | the invite screen      |
| `session_auto_closed`     | Kiroku   | no                 | no         | that session's summary |
| `announcement`            | Kiroku   | no                 | no (N9)    | its link, if it has one |

- The first, second and fourth exist as pushes and keep their type names.
- `friend_via_invite_link` is new: when somebody becomes your friend through your invite link, nobody is told today.
- `session_auto_closed` is new: a session that was left running and got closed for you.
- `announcement` is new: something Petr writes, such as what a new version brings. Maintenance, a forced update and new terms keep their own blocking screens. They're not list material.
- Session invites exist only where shared sessions do (`SHARED_SESSIONS`).

The drawings also show a thank-you for a tip and a welcome line. They're examples of what a Kiroku row can say, not part of the first build.

Later kinds are in §7.

---

## 3. How it behaves

### 3.1 The bell

- It shows on Home only.
- The number is how many notifications arrived since the list was last opened. Nothing new means no number, just the bell.
- A pending request you've already seen doesn't count again. It stays in the list until it's answered (§3.2).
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
- A row whose person has since been blocked, or whose account is gone, isn't shown.
- Offline shows what was loaded last. The buttons follow the rules of the actions behind them.
- Pull to refresh reads the newest page again. Older pages load as you scroll.

---

## 4. Contract

All of §4 is a proposal. The server side lives in `kiroku-api`.

### 4.1 The record

One record per notification, per person who receives it:

```ts
type NotificationRecord = {
  /** Sorts by time, newest last */
  id: string;
  type: NotificationType;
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
- **Kept**: the newest 100 per person, and nothing older than 90 days.

### 4.2 Reading

`GET /v1/notifications?limit=&before=`, in the shape of `GET /v1/feed`: `limit` 1 to 50 with a default of 20, `before` the opaque `nextCursor` of the previous page.

```ts
type NotificationsResponse = {
  items: NotificationRecord[];
  nextCursor: string | null;
  /** When the list was last opened (ms). Absent means never. */
  seenAt?: number;
};
```

- App open carries the newest page and `seenAt`, so the bell is right at launch without a second request.
- A new record reaches a running app over the user's own channel, as every other server change does.
- The number on the bell is counted in the app: records and announcements newer than `seenAt`.

### 4.3 Seen

`POST /v1/notifications/seen` with `{seenAt}`. The server keeps the later of the stored value and the new one, so it never moves back. The app sends it when the list opens, and holds it in the write queue when offline.

### 4.4 Announcements

Stored once, not once per person, and merged into each person's list when it's read.

```ts
type Announcement = {
  id: string;
  published_at: number;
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
- Petr publishes one through the admin API. A command in `kiroku-cli` is enough to start; a form in the admin web can follow.
- No push (N9).

### 4.5 Settings

The push switches stay as they are. The list has no switch.

### 4.6 The flag

Everything the user would notice sits behind `NOTIFICATION_BELL`, off by default. The API goes to production before any app build that needs it, and writes records from that day, so the list isn't empty when the flag turns on.

---

## 5. Pieces

| Piece                                                                | Repo                   | Needs                      |
| -------------------------------------------------------------------- | ---------------------- | -------------------------- |
| A. Looks                                                             | none                   | done: §6                   |
| B. Records behind the three pushes, the two routes, app open         | kiroku-api             | nothing                    |
| C. `CountBadge` with dark text                                       | Kiroku                 | nothing                    |
| D. The bell, its number, the data and its Onyx keys                  | Kiroku                 | B, C                       |
| E. The list: sections, rows, buttons, the empty state, the route     | Kiroku                 | the data from D            |
| F. Records for a friend through an invite link and for an auto-close | kiroku-api             | B                          |
| G. Announcements: storage, the merge, publishing                     | kiroku-api, kiroku-cli | B                          |
| H. Phone build, then the flag                                        | Kiroku                 | D, E, API in production    |

C is tiny and changes the Friends tab's count too, so it goes first and by itself. D and E can be built against §4 before B is in production. F and G don't hold up H: the list is useful with the friend and invite events alone.

---

## 6. Look

Petr picked the number over a dot, and one list over tabs, on 2026-12-22 from finished drawings. The drawings are on [the design canvas](https://claude.ai/artifact/UkUeC4TCGzoGaxHjAg3RrS) (private to Petr). The reference pictures the build gets compared against are kept outside the repo. This section is meant to be enough without either.

**Proposal** marks what the drawings show but Petr wasn't asked about.

Sizes are in points on a 393 wide screen, and type is size/line height. Colours are theme names.

### 6.1 The bell

Home's header keeps its 72 height, its line underneath, and the photo and name on the left. The bell is the only new thing in it.

| Part              | Value                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- |
| Touch target      | 44 x 44, centred vertically, 8 from the right edge                                 |
| Glyph             | `assets/images/bell.svg` at 24, `theme.icon`, centred in the target                |
| Number            | `CountBadge`: 18 high, at least 18 wide, 4 at the sides, 11 bold                   |
| Number, colours   | `theme.success` behind, `theme.textOnBrand` for the digits, a 2 ring in `theme.appBG` |
| Number, place     | top 6 inside the target, its right edge on the target's right edge                 |
| Nothing new       | no number                                                                          |
| Screen reader     | "Notifications, 3 new"; "Notifications" when there's nothing new                   |

- The glyph is narrower than its box, so it ends 20 from the screen's edge, the same as the photo on the left.
- A wider number grows to the left, over the bell, and stays on screen.
- **`CountBadge` changes.** It draws its digits in `theme.textLight` today, which is hard to read on yellow. The picked look uses `theme.textOnBrand`, the Join button's dark text. The Friends tab's count changes with it. (**Proposal**: it's in every drawing, but he wasn't asked.)
- **Yellow, not red.** Red already means "live" on the start button and the live card.
- "99+" covers most of the bell. Counts that high are unlikely. A lower cap such as "9+" would avoid it. (**Proposal**: keep `CountBadge`'s 99.)
- `bell.svg` is in the repo but isn't exported from `KirokuIcons` yet.

### 6.2 The list screen

A screen pushed over Home, without the tab bar. `HeaderWithBackButton` with the title.

| Part          | Value                                                                              |
| ------------- | ---------------------------------------------------------------------------------- |
| Section label | as `FriendListSectionHeader`: at least 36 high, 16 at the sides, 6 under the text, 13 bold, `theme.icon` |
| Label text    | "Waiting for you · 2", "New · 2", "Earlier"                                        |
| Row           | at least 72 high, 8 above and below, 16 at the sides, everything centred vertically |
| Photo         | 52 round, then 14 to the text                                                      |
| Name          | 15/20 bold, `theme.text`, one line, cut with an ellipsis                           |
| Time          | 13/18, `theme.icon`, at the right end of the name's line, 8 from the name          |
| Second line   | 13/18, 3 under the name, two lines at most                                         |

The rows are the Friends tab's rows: the same photo, name and second line, at the same sizes.

### 6.3 Rows

- **The second line's colour says how fresh it is**: `theme.textSupporting` under "Waiting for you" and "New", `theme.icon` under "Earlier". The Friends tab does the same for friends who are drinking now and those who aren't.
- **A waiting row** ends in two buttons and shows no time. They're the pair from Home's invite card: a round decline (28, `theme.buttonDefaultBG`, a 12 close mark in `theme.icon`), then the small yellow button (28 high, 12 at the sides, 11 bold), each 8 from what's before it. The yellow one says "Join" or "Accept".
- **A row from the app** is named "Kiroku". Its photo is a white 52 circle with `assets/images/app-logo.svg` at 60 in the middle, and in light a 1 inner line in `theme.border`.
- **Somebody without a photo** gets the app's usual silhouette.
- **No icons** in the second line. Every row reads the same way: who, then what.
- **Time** is short: "35 min", "3 h", "Yesterday", then a weekday ("Sat"), then a date ("14 Dec").

### 6.4 Nothing yet

The bell glyph at 36 in `theme.icon`. 16 under it "Nothing here yet" at 17/22 bold. 6 under that one sentence at 15/20 in `theme.icon`. All centred with 44 at the sides, and sitting above the middle of the screen (132 of room under it).

### 6.5 Texts

All of it is a **proposal**. The Czech follows the wording of today's pushes where there is one.

| Where                     | English                                                                    | Czech                                                                     |
| ------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Title                     | Notifications                                                              | Oznámení                                                                  |
| Sections                  | Waiting for you · New · Earlier                                            | Čeká na vás · Nové · Dříve                                                |
| Buttons                   | Join · Accept                                                              | Připojit se · Přijmout                                                    |
| `session_invite`          | Invited you to Pivo u Kuby                                                 | Zve vás do relace Pivo u Kuby                                             |
| `friend_request_received` | Wants to be friends                                                        | Chce se s vámi přátelit                                                   |
| `friend_request_accepted` | Accepted your friend request                                               | Žádost o přátelství přijata                                               |
| `friend_via_invite_link`  | Became your friend through your invite link                                | Jste přátelé díky vašemu zvacímu odkazu                                   |
| `session_auto_closed`     | Your session Friday night was still open, so we closed it.                 | Vaše relace Páteční večer zůstala otevřená, tak jsme ji ukončili.         |
| Time                      | 35 min · 3 h · Yesterday · Sat · 14 Dec                                    | 35 min · 3 h · Včera · So · 14. 12.                                       |
| Nothing yet               | Nothing here yet                                                           | Zatím tu nic není                                                         |
| Nothing yet, the sentence | Friend requests, session invites and news from Kiroku will show up here.   | Objeví se tu žádosti o přátelství, pozvánky do relací a novinky z Kiroku. |

The Czech lines avoid a verb that needs the person's gender, as the pushes do.

### 6.6 What wasn't picked

- **A dot on the bell.** Calmer, but it can't tell one new thing from ten.
- **Tabs by kind** (All, Friends, Kiroku). They cost 48 of height, and most days two of the three would be empty.

### 6.7 What isn't drawn

- A row being pressed, and a button while its request is on the way.
- The list while it loads for the first time.
- A row that opens nothing when tapped, such as an announcement without a link.

---

## 7. Later

- **Rounds and claims** in a shared session (Sessions v2, W6c).
- **Reactions and comments** on a session, when the feed gets them ([`session-feed.md`](./session-feed.md), §7). Several people reacting to one session should become one row, not five.
- **A number on the app's icon.**
- **A push for news**, if it turns out people miss it in the list.
- **Tabs or filters**, when the list regularly holds more than a screen of new rows.
- **Push on the web.**
