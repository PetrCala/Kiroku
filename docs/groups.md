# Groups (shown to people as "Crews")

The same few people, kept together: one place that shows who's out now, how everyone's month looks and what the last sessions were, and that starts a session with all of them at once.

The working name on screen is **Crew** in English and **Parta** in Czech (§2). Code, routes, database paths and API names say `group`, so a different name is one change per language.

Everything here is behind the `GROUPS` flag, off for store installs.

---

## 1. Decisions for Petr to confirm

Petr asked for groups like Strava clubs: see how friends in the group are doing, compare statistics, start shared sessions with the group easily, and a better name. How it's done below is a proposal. The ones most worth a look come first.

| #   | Decision                        | Choice                                                                                                                                                                                                                          |
| --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | The name                        | **Crew / Parta** (§2).                                                                                                                                                                                                          |
| G2  | What's compared                 | **Alcohol-free days and everyone's usual drink.** Units, drinks and sessions are never lined up next to each other, and nothing is ranked (§6).                                                                                 |
| G3  | Who takes part in comparing     | **Only people who say yes, and only they see it.** Each person switches it on for each group, and can switch it off again at any time.                                                                                          |
| G4  | What being in a group reveals   | **Your name, your photo and that you're in it.** Your sessions stay with your friends. A group doesn't widen who sees them (§5).                                                                                                |
| G5  | Joining doesn't make friends    | **Correct, unlike joining a session.** Members you aren't friends with have an "Add friend" button.                                                                                                                             |
| G6  | Getting in                      | **An invite you accept, or a link you open.** Nobody is ever added without saying yes.                                                                                                                                          |
| G7  | Roles                           | **Owner, admin, member.** One owner. An owner who leaves picks who takes over, with the longest-standing member preselected, as Petr decided for shared sessions on 2026-12-22.                                                 |
| G8  | Leaving, removing               | **Quiet.** Nobody is told. Somebody who was removed can't come back through the link.                                                                                                                                           |
| G9  | Starting a session              | **One button on the group's page.** The group's friends of yours are ticked already. The session also shows on the group's page, where any member can join it.                                                                  |
| G10 | Where it lives                  | **A strip at the top of the Friends tab.** Not a new tab, and nothing on Home. With no groups there's only one quiet line under the friend list.                                                                                 |
| G11 | Notifications                   | **An invite is a push and a row in the list. The rest is a row only.** Nothing tells you that somebody is drinking, and nothing reminds you that it's been a while.                                                             |
| G12 | Size                            | **40 people per group** (the same as a shared session, so a whole group fits in one), and **20 groups per person**.                                                                                                              |
| G13 | The picture                     | **An emoji on a tile, picked from a set.** No uploads, so nothing to moderate, and a tile can't be mistaken for a person.                                                                                                       |
| G14 | No chat, posts, events or goals | Not in the first version (§11).                                                                                                                                                                                                 |

---

## 2. The name

| English / Czech          | For                                                                                                        | Against                                                                                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Crew / Parta** (pick)  | Says "our people" and nothing about drinking. "Parta" is the everyday Czech word for exactly this.         | Common word, so it can't be owned. Na pivo, a Czech beer app, calls its friends tab "Parta". The Czech plural "party" reads like the English word (see below). |
| Table / Stůl             | Who you sit with. A Czech pub has its regulars' table, and the picture is easy to draw.                    | "Your tables" sounds like bookings or spreadsheets.                                                                                                            |
| Regulars / Štamgasti     | Warm, and very Czech.                                                                                      | Suggests drinking often, and has no natural singular for one group.                                                                                            |
| Circle / Kruh            | Clear, hints at privacy.                                                                                   | Generic, no character, and Life360 is known for it.                                                                                                            |
| Nakama                   | Japanese for close companions, a sibling of the name Kiroku.                                               | Most people would need it explained, and it doesn't bend in Czech sentences.                                                                                   |

"Rounds" is out: it means something else in shared sessions already, and other drinking trackers use it as a name. "Club" and "team" sound organised or competitive.

**The plural in Czech.** "Party" is the right plural of "parta", but on a screen it reads as parties. The section on the Friends tab therefore uses the singular as a collective, "Parta", and other texts are written so that they don't need the plural.

No trademark register was searched. That's worth doing before the name goes into a store listing.

**One change per language.** The noun and its forms live in one object at the top of each language file. No other string spells it out. The server's push texts don't use it at all: they name the group itself ("Kuba invited you to Pivaři").

---

## 3. What others do

| Product      | Taken from it                                                                                                                    | Left behind                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Strava clubs | Owner, admin and member. The owner hands over before leaving. Private activities stay out. This week and last week, nothing else. | The leaderboard. Club posts in the main feed, their most common complaint.                                                       |
| Discord      | A link that can be reset.                                                                                                        | Expiry, use limits and permission grids. Too much for ten friends.                                                               |
| WhatsApp     | Asking first. Its "who can add me to groups" setting had to be added because people were being added without a say.                | Adding people directly. A random new admin when the last one leaves.                                                             |
| Duolingo     | Working together goes down better than leagues.                                                                                  | Leagues, streaks, reminders.                                                                                                     |
| Splitwise    | A group is a name, a picture and people. It takes seconds to make.                                                               | Not being able to leave with something open.                                                                                     |
| Garmin       | Nothing                                                                                                                          | Leaderboards that everybody on them is part of by default.                                                                       |
| Fitbit       | Private groups of friends stayed when open groups and challenges were shut in 2023.                                              | Open groups.                                                                                                                     |
| Untappd      | Nothing                                                                                                                          | Badges for more check-ins.                                                                                                       |
| Na pivo      | Seeing who's out, and joining at the table with a code.                                                                          | The 30-day ranking by beers.                                                                                                     |
| Dry Days     | Comparing alcohol-free days between friends.                                                                                     | Ranking them.                                                                                                                    |

The apps that track pub nights compare how much people drank. The apps that help people cut down compare alcohol-free days, if anything. Kiroku is the first kind of app, and takes the second kind's measure.

---

## 4. How it behaves

### 4.1 On the Friends tab

From the top: friend requests (as today), group invites waiting for an answer, the groups, then the friend list as today.

- **An invite** is one row: the group's tile, "Kuba invited you", the group's name, a round decline and a yellow **Join**. At most two show, then "and 1 more" opens the rest.
- **The groups** are one strip that scrolls sideways, so ten groups take the same room as one, and the friend list stays where it is. Each is a tile with the name under it. A red dot on the tile means a session is on in that group. The last tile is a plus with "New".
- **No groups and no invites**: no strip, no heading. One quiet line under the friend list, in the style of "Have a session code?", says "Going out with the same people? **Start a crew**".

### 4.2 Making one

One screen: a name (1 to 30 characters), a tile, and **Create**. The next screen is the invite screen (§4.4), because a group of one isn't one yet. Leaving it leads to the group's page.

### 4.3 The group's page

One screen, scrolled from the top:

1. **The tile, the name, and the people**: up to five photos in a stack and "7 people". Tapping them opens the members.
2. **A session that's on**, when there is one: its name, who's in it, how long it's been going, and **Join**, or **Open** if you're in it. Up to three.
3. **Start a session** (yellow) and **Invite** next to it. With a session on, Start becomes the quieter of the two, because joining is the likelier choice.
4. **This month** (§6): up to four people and "See everyone".
5. **Sessions**: the same cards as on Home, only those of the group's members who are your friends, and your own. Newest first. When some members aren't your friends, one line under the heading says so: "You're not friends with 2 people here, so their sessions don't show", and opens the members.

The three dots in the header open the settings (§4.7).

### 4.4 Inviting

The invite screen is the one shared sessions use: a card with the QR code, the link under it, **Share link**, and **Pick friends**.

- The link is `app.kiroku.cz/g/<code>`. The code has 10 characters, belongs to the group, and works until an admin resets it.
- Picking friends sends each of them an invite. Friends already in it or invited already are shown as such and can't be ticked.
- **Everyone in the group may invite.** Admins can limit that to themselves in the settings. Then members see neither the link nor the picker.
- Whoever sent an invite, and any admin, can take it back.

### 4.5 Joining

Opening the link, or tapping an invite, leads to one screen:

> 🦊
> **Join Pivaři?**
> 7 people. Kuba, Terka and 2 other friends of yours are in it.
> Everyone in the crew will see your name and photo. Your sessions stay with your friends.
> [Join] [Not now]

- Signed out, the screen shows the name and the number of people, and keeps the link through sign-up, as session links do.
- After joining, the group's page opens.
- A link that was reset, a group that's gone, a person who was removed, and a block between the joiner and any member all get the same answer: "This link doesn't work any more. Ask for a new one." Nobody learns which.
- A full group says it's full.

### 4.6 The members

A list like the friend list: the photo, the name, and "Owner", "Admin" or nothing. The owner has the crown that marks the host of a shared session. You come first, then the owner, the admins and the rest by when they joined.

- Somebody who isn't your friend has **Add friend**, or "Request sent".
- A tap opens the profile. For admins, three dots on the row offer what they may do (§5.2).
- Pending invites are at the bottom, with **Take back** for those who may.

### 4.7 Settings

- For admins: the name and tile, "Everyone can invite", reset the link.
- For everyone: "Compare my month" (§6.3), report the group, leave.
- For the owner: hand over, delete the group.

**Leaving** asks once: "Leave Pivaři? Nobody is told. You'll need an invite or the link to come back." The owner first picks who takes over. The last person to leave ends the group, and the question says that.

**Deleting** ends it for everyone and removes the link and the pending invites. Sessions belong to people, not to the group, so nothing anybody logged is touched.

### 4.8 Starting a session with the group

**Start a session** opens one sheet: "Who's coming?" The group's members who are your friends are listed and ticked. Members who aren't your friends are listed below with a note that they can join from the crew's page. One button: **Start**.

Then, in this order:

1. The live session starts, as it does from Home. **This never waits for anything else.** If a later step fails, you're in your session, and a message says the others couldn't be reached and that you can invite them from there.
2. The session becomes shared and the ticked friends get today's session invite, with its push.
3. The session is shown on the group's page. Every member can see that it's on, who's in it, and can join. The sheet says so.

- Joining from the group's page goes through the join screen shared sessions have. Somebody who isn't friends with the host becomes one there, after the same clear question as today.
- If you already have a live session, the button says **Bring the crew in** and shares that one.
- Nobody gets a push without being ticked by a person. The session appearing on the page is silent.
- When it ends, it's gone from the page. The sessions people logged are in the feed below.

**In the other direction**, the invite picker of any shared session gets the groups as chips over the friend list. Tapping "Pivaři" ticks everyone in it who can be invited.

This needs `SHARED_SESSIONS` as well. Without it neither the button nor the chips are shown, and the group's page has everything else.

### 4.9 Without a connection

The page, the members and the comparison show what was loaded last. Everything that changes a group needs a connection, as with shared sessions, and its buttons are off without one.

---

## 5. Who sees what

### 5.1 The rule

**Being in a group together shows a name and a photo. Being friends shows sessions. Agreeing to compare shows the comparison.** The three don't leak into each other.

| What                                   | Friend in the group         | Member who isn't a friend | Outside the group |
| -------------------------------------- | --------------------------- | ------------------------- | ----------------- |
| Name, photo, role                      | yes                         | yes                       | no                |
| Sessions, photos, calendar, "live now" | as today, by their settings | **no**                    | as today          |
| A session started with the group       | that it's on, and who's in  | that it's on, and who's in | no               |
| Alcohol-free days, usual drink         | if both compare             | if both compare           | no                |
| Units, drinks, times, places           | in the calendar, as today   | **no**                    | as today          |

Why friendship stays the gate: a session's setting says "friends" or "private". If a group showed "friends" sessions to somebody who isn't a friend, the setting would stop meaning what it says, and it would do so for sessions logged years before the group existed.

The settings that exist keep working, and always win:

- **A private session** isn't in the feed and isn't counted in the comparison.
- **"Hide from all friends"** takes a person out of the comparison in every group, and the switch in the group says why it's off.
- **Hidden from one friend**: that friend doesn't see them in the comparison either.
- **A block**: the two don't see each other anywhere in the group. Neither is told, and neither is removed. 
- **A banned account** isn't shown to anyone.

### 5.2 What each role may do

|                                                | Member            | Admin       | Owner       |
| ---------------------------------------------- | ----------------- | ----------- | ----------- |
| See the page, start a session, compare, leave  | yes               | yes         | yes         |
| Invite                                         | if everyone may   | yes         | yes         |
| Take back an invite                            | their own         | any         | any         |
| Change the name and tile, who may invite, reset the link | no      | yes         | yes         |
| Remove people                                  | no                | members     | anyone else |
| Make and unmake admins                         | no                | no          | yes         |
| Hand over, delete                              | no                | no          | yes         |

An admin can't remove another admin, so two admins can't fight over a group.

If the owner's account is deleted, the group goes to the admin who joined first, or to the member who joined first if there's no admin.

### 5.3 Pressure to join

A group can be used to watch somebody: a parent, a partner, a coach. Three things keep that from working. Joining shows no sessions and no numbers. The comparison goes both ways, so nobody can look without being seen. Leaving, and switching the comparison off, is one tap and silent.

---

## 6. Comparing

### 6.1 The problem

A comparison raises whatever it counts. In a walking trial, competing added about 920 steps a day over the control group, and a shared team goal about 640. Put drinks on the board, and the board pushes drinks. There's a second reason: Google Play forbids the "favorable portrayal of excessive, binge or competition drinking", and Apple refuses apps that encourage excessive drinking (guideline 1.4.3). A table of who had the most is a drinking competition with a scoreboard, whatever the text around it says.

No study of a drinking leaderboard among friends turned up, for or against. What follows is reasoning from nearby evidence, and the evidence is linked in §12.

Hiding everything isn't the answer either. Friends in Kiroku already see each other's units in the calendar and on the feed's cards. The harm isn't in the number. It's in the lining up.

**So: the group never lines up amounts.** Not units, not drinks, not sessions, not hours. They stay on each person's own page and cards, one person at a time, where friends see them today.

### 6.2 What it shows

**Alcohol-free days.** Each person's count for the month, of the days that are over: "19 of 22". This is the one number in the app where more isn't more drinking.

**Not ranked.** You're first, everyone else is in alphabetical order, whatever the counts. No places, no medals, no first and last, no colour for good or bad. There are two reasons:

- **An unlogged day looks like an alcohol-free day.** A ranking would be won by not logging, and logging is what the app is for. Without a ranking nobody gains by leaving a drink out.
- **A ranking has a last place.** The person at the bottom of this one is the person who's drinking most, named in front of their friends. That's shaming, and it doesn't help them.

**Everyone's usual.** The kind of drink each person logged most this month: "Mostly beer". It's what friends actually tease each other about, and it says nothing about how much. Somebody with nothing logged has no usual, and the row just shows their days.

**Which days the crew takes off.** One small chart, Monday to Sunday: on what share of Mondays, of Tuesdays and so on people logged nothing. It's about the group, not about anybody in it, so it needs at least three people who compare.

**Your own month, to you only.** Under your own row: "By this day last month: 17". Only you see it. It's worded the same whether it went up or down.

**This month and last month**, nothing further back. A month that has just started has nothing to show yet, so on the 1st last month is open.

### 6.3 Saying yes

Until you say yes, the section has no numbers, only an offer:

> **How's everyone's month?**
> Compare alcohol-free days and everyone's usual drink. 4 people here do.
> They'll see how many alcohol-free days you had this month and last, and what you drink most. Never which days, how much, or where.
> [Compare my month]

- It's a choice of its own, made on the group's page. It isn't part of joining, and nothing is ticked in advance: a log of drinking is health data in the sense of the GDPR as we read it, and agreeing to share it has to be a separate, clear act.
- It's per group.
- Switching it off takes your row away from everyone, also from phones that have already loaded it.
- The server keeps when you agreed.

### 6.4 What was considered and dropped

| Idea                                       | Why not                                                                                                                                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ranking by units, drinks or sessions       | §6.1.                                                                                                                                                                                                                |
| Ranking by fewest units                    | Won by not logging, and the last place is the same shaming.                                                                                                                                                          |
| Biggest night, longest session             | Rewards the most dangerous way to drink.                                                                                                                                                                             |
| The group's total units                    | Reads as a score to beat. No single person is exposed, and the group still pushes.                                                                                                                                   |
| You against the group's average            | Feedback like this lowers drinking a little when the average is lower than people think (about one drink a week in student trials). Inside a group that drinks a lot, it tells everyone that a lot is normal. And in a group of four an average gives people away. |
| Streaks of alcohol-free days               | A streak that breaks is visible to everyone, and a broken streak is a known moment for giving up. Your own is in Statistics.                                                                                         |
| "More than usual", "less than usual"       | "More than usual" next to somebody's name is a comment on their drinking. Leaving it blank says the same thing.                                                                                                      |
| Which days, as a strip or a calendar       | The count is enough to compare. Which days is a pattern of life, and members who aren't friends would see it. Friends have the calendar.                                                                              |
| Evenings out together                      | Friendly, but it makes a month with fewer evenings out look like a failure. The feed shows shared evenings without counting them.                                                                                    |
| A goal together, such as a dry January     | The best of the ideas not built. It needs its own design for what counts and what happens to somebody who drops out (§11).                                                                                            |

### 6.5 How it's counted

- **A day counts as logged** when it has at least one drink in a session the group may count. A session is filed under the day it started, in the session's own time zone, as in the calendar. Deleted drinks don't count, and neither does a session without any.
- **Private sessions aren't counted**, so their day shows as alcohol-free. The note under the list says so: "Days with nothing logged. Private sessions aren't counted."
- **Today isn't counted** until it's over, so nobody's evening is a day off at noon.
- The number of days is the same for everyone apart from time zones.
- **The usual** is the kind with the most drinks logged in the month. On a tie, the one logged most recently.

---

## 7. Notifications

Built on the notification system ([`notifications.md`](./notifications.md)). Its rule N8 holds: nothing nudges towards drinking.

| Kind                   | Who gets it                                                   | Push | List                    | A tap opens |
| ---------------------- | ------------------------------------------------------------- | ---- | ----------------------- | ----------- |
| `group_invite`         | the person invited                                            | yes  | Waiting for you: Join, decline | the join screen |
| `group_member_joined`  | who invited them; for a link, the owner and admins            | no   | yes                     | the group   |
| `group_role_changed`   | the person who was made an admin or the owner                 | no   | yes                     | the group   |

- `group_invite` has its own switch in Settings > Notifications, on by default.
- The waiting row comes from the pending invite itself, so it goes away wherever it's answered.
- An invite into a session started from a group is the existing `session_invite`.
- **Silent**: leaving, being removed, no longer being an admin, a declined invite, a changed name, somebody joining or leaving the comparison, a session starting on the group's page.

---

## 8. Contract

The server side is in `kiroku-api`. Every route is under `/v1/groups`, needs a signed-in user unless it says otherwise, and answers in the usual envelope with `onyxData`.

### 8.1 Stored

```ts
// groups/{groupId}: the one source of truth. Changed only in a transaction on this path.
type GroupDoc = {
  name: string; // 1 to 30 characters, trimmed, one line
  icon: string; // a key such as "fox", /^[a-z][a-z0-9_]{0,23}$/. The app maps it to an emoji
  created_at: number;
  created_by: UserID;
  members_can_invite?: false; // absent means true
  invite_code?: string;
  members: Record<UserID, {
    role: 'owner' | 'admin' | 'member';
    joined_at: number;
    joined_via: 'created' | 'invite' | 'link';
    invited_by?: UserID;
    shares_month_at?: number; // when they agreed to compare. Absent means they don't
  }>;
  invites?: Record<UserID, {invited_by: UserID; invited_at: number}>;
  removed?: Record<UserID, {removed_by: UserID; removed_at: number}>;
  sessions?: Record<DrinkingSessionId, {added_by: UserID; added_at: number}>; // live ones, pruned when read
};

// group_invite_codes/{code}: groupId
// users/{uid}/groups/{groupId}: true
// users/{uid}/group_invites/{groupId}: {name, icon, invited_by, invited_at}
```

- **The document decides, the per-user copies follow.** A change is one transaction on `groups/{id}`, then one multi-path update of the copies, then the fan-out. A read that finds a copy without a membership drops the copy.
- `users/{uid}/groups` and `group_invites` travel with the rest of the user's own record at app open. They hold ids and what an invite row needs, never the group's code or its people.
- Members and invites together never exceed 40. The owner always exists while there's a member.
- All new paths are closed to clients in the database rules.

### 8.2 On the wire

`groups_{groupId}` in Onyx, made for the person who reads it:

```ts
type Group = {
  id: string;
  name: string;
  icon: string;
  created_at: number;
  members_can_invite: boolean;
  members: Record<UserID, {role: GroupRole; joined_at: number}>;
  member_profiles: Record<UserID, {display_name: string; photo_url?: string}>; // members and invited
  invites?: Record<UserID, {invited_by: UserID; invited_at: number}>; // only for those who may invite
  /** Whether the reader compares their month here */
  shares_month: boolean;
  /** How many people compare, the reader included */
  sharing_count: number;
  sessions?: Record<DrinkingSessionId, {
    name?: string;
    host_id: UserID;
    start_time: number;
    timezone?: string;
    member_ids: UserID[];
    join_code?: string; // absent when the reader is in it, or may not join
  }>;
};
```

Members who are banned, or blocked in either direction with the reader, are left out of `members`, `member_profiles`, `invites` and the counts.

A change reaches the other members as a small `merge` on their `groups_{id}`, never as the whole group. Somebody who's no longer in it gets `set groups_{id}: null`, `groupFeed_{id}: null` and `groupMonths_{id}: null`.

### 8.3 Routes

| Route                                      | Body                              | Who                  | Does                                                                                                                                                                         |
| ------------------------------------------ | --------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /`                                    |                                   |                      | `set` of every group the caller is in, without `sessions` details beyond ids. Heals the index.                                                                                |
| `POST /`                                   | `{group_id, name, icon}`          |                      | Creates. The app makes the id, so sending it twice creates one group.                                                                                                        |
| `GET /{id}`                                |                                   | member               | `set` of one group, with live sessions checked and ended ones pruned.                                                                                                        |
| `POST /{id}/update`                        | `{name?, icon?, members_can_invite?}` | admin, owner     | Changes them.                                                                                                                                                                |
| `POST /{id}/delete`                        |                                   | owner                | Ends the group for everyone.                                                                                                                                                 |
| `GET /{id}/code`                           |                                   | who may invite       | Sidecar `groupCode: {code}`. Made on first use. Never stored in Onyx.                                                                                                         |
| `POST /{id}/code/reset`                    |                                   | admin, owner         | A new code. The old one stops at once.                                                                                                                                       |
| `POST /{id}/invites`                       | `{user_ids}` (1 to 39)            | who may invite       | Friends only. Sidecar `groupInvites: Record<uid, 'invited' \| 'already_invited' \| 'already_member' \| 'unable'>`.                                                            |
| `POST /{id}/invites/withdraw`              | `{user_id}`                       | inviter, admin, owner |                                                                                                                                                                             |
| `POST /{id}/invites/respond`               | `{accept}`                        | the invited person   | Joins, or drops the invite.                                                                                                                                                  |
| `GET /code/{code}`                         |                                   | anyone, signed out too | Sidecar `groupPreview: {name, icon, member_count}`, and `friend_ids` and `is_member`, `group_id` for a signed-in caller where they apply (`group_id` only if they're a member). |
| `POST /join`                               | `{code}`                          |                      | Joins. Joining a group you're in already succeeds and repairs the index. Sidecar `groupId`.                                                                                    |
| `POST /{id}/leave`                         | `{successor_id?}`                 | member               | The owner has to name a successor, unless they're alone. Alone, the group ends.                                                                                              |
| `POST /{id}/members/remove`                | `{user_id}`                       | by §5.2              |                                                                                                                                                                              |
| `POST /{id}/members/role`                  | `{user_id, role}`                 | owner                | `owner` hands over, and the old owner becomes an admin.                                                                                                                      |
| `POST /{id}/compare`                       | `{share}`                         | member               | On or off. Off also takes the row off the others' devices.                                                                                                                   |
| `GET /{id}/month?month=YYYY-MM`            |                                   | member who compares  | §8.4.                                                                                                                                                                        |
| `GET /{id}/feed?limit=&before=`            |                                   | member               | As `GET /v1/feed`, over the members who are the caller's friends. Onyx key `groupFeed_{id}`, sidecar `feedPage`.                                                              |
| `POST /{id}/sessions`                      | `{session_id}`                    | member               | Shows a live shared session on the page. The caller has to be in the session and allowed to invite to it.                                                                    |

Answers:

- **404** for a group the caller isn't in, an unknown id, a code that doesn't work, a removed person and a block. One body for all of them.
- **403** for something the caller's role doesn't allow.
- **409** with `reason`: `full`, `too_many_groups`, `successor_required`, `not_sharing`, `session_not_live`.
- **400** for a bad name, icon or month, with the name's reason where the profile route gives one (bad language).
- Creating, inviting, code lookups and joins are rate-limited per person, and code lookups per address too. The caps are enforced in the data.

### 8.4 The month

```ts
// groupMonths_{groupId}: Record<'YYYY-MM', GroupMonth>
type GroupMonth = {
  people: Record<UserID, {
    days: number; // days of the month that are over
    free_days: number; // of those, days with nothing logged
    usual?: DrinkKey;
  }>;
  /** Monday first. Share of days with nothing logged, 0 to 1. Only with 3 or more people */
  weekdays?: number[];
  /** The reader's own count by the same day a month earlier. Only for the current month */
  own_before?: {days: number; free_days: number};
  generated_at: number;
};
```

- The current and the previous month only, with a day of slack for time zones. Anything else is a 400.
- One bounded query by `start_time` per person who compares, widened by a day on both ends and filtered by the session's own day. A person's month is kept in memory for ten minutes, the reader's own never.
- A person whose read fails is left out of that answer. It isn't shown as zero.
- `people` holds the reader and everyone who compares and whom §5.1 lets the reader see.

### 8.5 Closing an account

Before the user's record is wiped: leave every group, hand over what they own (§5.2), end groups they were alone in, drop invites to them and by them, and replace their id where it's kept as `invited_by`, `removed_by`, `created_by` or `added_by`. If that fails the closing fails and can be tried again, as with shared sessions.

### 8.6 Flags

- `GROUPS` gates every surface, every read and the join link. Off: the link says "Not available yet", as session links do.
- The start button, the live sessions and the chips also need `SHARED_SESSIONS`.
- The feed on the group's page also needs `SESSION_FEED`.
- The API has no flag. It goes to production before a build that needs it.

---

## 9. Look

It's built from what the Friends tab and the shared session screens use. Sizes in points on a 393 wide screen.

### 9.1 The tile

A square with rounded corners (30% of its size), `theme.cardSoftBG` behind, the emoji centred at half the tile's size. People are round, groups are square. Sizes: 72 on the group's page and when joining, 60 in the strip, 52 in rows, 28 in chips.

24 pictures to choose from: animals, food, sport, music, weather, and a beer, a glass of wine and a coffee among them. A new group starts with a random one that isn't a drink. An unknown key shows the name's first letter in 700.

### 9.2 The strip on the Friends tab

| Part         | Value                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| Heading      | `FriendListSectionHeader`, "Crews · 2" (Czech "Parta · 2")                                             |
| Tiles        | 60, 14 between them, 16 at both ends, scrolling sideways without a bar                                 |
| Name         | 12/16, `theme.text`, one line, centred in 72, 6 under the tile                                         |
| Session on   | a 12 dot in `theme.danger` with a 2 ring in `theme.appBG`, on the tile's top right corner              |
| New          | a tile with a 20 plus in `theme.icon`, "New" under it in `theme.textSupporting`                        |
| Invite row   | as `UserOverview`: 72 high, 52 tile, 14 gap, name 15/20 bold, "Kuba invited you" 13/18, round decline 28, yellow **Join** 28 |

### 9.3 The group's page

| Part              | Value                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| Header            | `HeaderWithBackButton`, the group's name as the title, three dots on the right  |
| Top               | the 72 tile on the left, to its right the photos (28, overlapping by 8, ring 2) and "7 people" 13/18 under them, a small arrow at the end |
| Buttons           | side by side, 48 high: **Start a session** takes the room, **Invite** is as wide as its text                          |
| Session on        | a card (`theme.cardSoftBG`, radius 12, 12 inside): the red live badge, name 15/20 bold, "Kuba, Terka and 2 more · since 18:47", the yellow button on the right |
| Section heading   | `FriendListSectionHeader`                                                                                            |
| Row in the month  | photo 36, 12 gap, name 15/20, under it the drink's icon 14 and "Mostly beer" 13/18; on the right "19" 17/22 bold and "of 22" 13/18; under both a 4 high bar, `theme.border` behind and `theme.appColor` for the share |
| Feed              | `SessionFeedCard` as on Home                                                                                         |

The bar is the same colour for everybody and at every length.

### 9.4 The month's own screen

"This month" and "Last month" as the app's top tabs, everybody's row, the weekday chart (seven bars, 96 high, `theme.appColor`, the weekday under each), the note, and "Stop comparing" as a quiet link at the end.

---

## 10. Texts

English is written here, Czech goes through the translation rules, with vykání and without verbs that need a person's gender. No string comments on how much anybody drinks. Alcohol-free days are never "good", "won" or "off to a great start".

---

## 11. Later

- **A goal together**, such as an alcohol-free January. Cooperative, opt-in per person, and it has to survive somebody dropping out without naming them.
- **"Start with Pivaři" in Home's plus menu**, once groups are used enough to earn the place.
- **A photo for the group**, with the image checks avatars have.
- **A chat or posts.** Everybody here has a chat with these people already. Reactions on feed cards come first.
- **Planning an evening**: a date, a place, who's coming.
- **Muting one group.** Only invites push now, so there's nothing to mute yet.
- **Approving people who come through the link**, if links leak in practice.
- **Telling members that a group was deleted.**

---

## 12. Sources

- Competing and working together in a walking trial (STEP UP): [Patel et al., 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6735420/)
- Feedback about how one's drinking compares: [Cochrane review of social norms interventions](https://www.cochrane.org/evidence/CD006748_social-norms-interventions-are-not-effective-enough-their-own-reduce-alcohol-use-or-misuse-among) (2015), and the [Drink Less app trial](https://pmc.ncbi.nlm.nih.gov/articles/PMC5847600/) (2018), which found no significant effect
- Being told you're below average can pull you up, shown for household energy, not for alcohol: [Schultz et al., 2007](https://doi.org/10.1111/j.1467-9280.2007.01917.x)
- [Google Play: Tobacco and Alcohol](https://support.google.com/googleplay/android-developer/answer/9878810?hl=en), [App Review Guidelines, 1.4.3](https://developer.apple.com/app-store/review/guidelines/)
- Consent has to be a separate, active choice: GDPR, Articles 4(11), 7 and 9
