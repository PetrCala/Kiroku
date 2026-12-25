# Groups (shown to people as "Crews")

The same few people, kept together: one place that shows who's out now, how everyone's month looks and what the last sessions were, and that starts a session with all of them at once.

The working name on screen is **Crew** in English and **Parta** in Czech (§2). Code, routes, database paths and API names say `group`, so a different name is one change per language.

Everything here is behind the `GROUPS` flag, off for store installs.

With `GROUP_STATISTICS` on as well, the people of a group can compare units, drinks and sessions too, for any period. That's in [`group-statistics.md`](./group-statistics.md), which has the last word wherever the two differ.

---

## 1. Decisions for Petr to confirm

Petr asked for groups like Strava clubs: see how friends in the group are doing, compare statistics, start shared sessions with the group easily, and a better name. How it's done below is a proposal. The ones most worth a look come first.

| #   | Decision                      | Choice                                                                                                                                                                                                                         |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1  | The name                      | **Crew / Parta** (§2).                                                                                                                                                                                                         |
| G2  | What's compared               | **Alcohol-free days and everyone's usual drink.** Nothing is ranked (§6). Amounts need a second yes (`group-statistics.md`). It still shows who drinks on more days. It's the least harmful measure found, not a harmless one. |
| G3  | Who's in the comparison       | **Friends in the group who both said yes.** Each person switches it on for each group, and off again at any time.                                                                                                              |
| G4  | What being in a group reveals | **Your name, your photo and that you're in it.** Everything about your drinking stays with your friends. A group never widens who sees it (§5).                                                                                |
| G5  | Joining doesn't make friends  | Unlike joining a session. Members you aren't friends with have an "Add friend" button.                                                                                                                                         |
| G6  | Getting in                    | **An invite you accept, or a link you open.** Nobody is ever added without saying yes.                                                                                                                                         |
| G7  | Roles                         | **Owner, admin, member.** One owner. An owner who leaves picks who takes over, with the longest-standing member preselected, as Petr decided for shared sessions on 2026-12-22.                                                |
| G8  | Leaving, removing             | **Quiet.** Nobody is told, except the person an owner hands over to. Somebody who was removed can't come back through the link, only by an admin's invite.                                                                     |
| G9  | Starting a session            | **One button on the group's page.** The friends in the group are ticked already. The session also shows on the group's page, where any member can join it. Only the session's host can put it there.                           |
| G10 | Where it lives                | **A strip at the top of the Friends tab.** Not a new tab, and nothing on Home. With no groups there's only one quiet line under the friend list.                                                                               |
| G11 | Notifications                 | **An invite is a push and a row in the list. The rest is a row only.** Nothing tells you that somebody is drinking, and nothing reminds you that it's been a while.                                                            |
| G12 | Size                          | **40 people per group**, the same as a shared session, so a whole group fits in one. **20 groups per person.**                                                                                                                 |
| G13 | The picture                   | **An emoji on a tile, picked from a set.** No uploads, so nothing to moderate, and a tile can't be mistaken for a person.                                                                                                      |
| G14 | Left out for now              | Chat, posts, events, goals (§11).                                                                                                                                                                                              |

---

## 2. The name

| English / Czech         | For                                                                                                | Against                                                                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Crew / Parta** (pick) | Says "our people" and nothing about drinking. "Parta" is the everyday Czech word for exactly this. | Common word, so it can't be owned. Na pivo, a Czech beer app, calls its friends tab "Parta". The Czech plural "party" reads like the English word (see below). |
| Table / Stůl            | Who you sit with. A Czech pub has its regulars' table, and the picture is easy to draw.            | "Your tables" sounds like bookings or spreadsheets.                                                                                                            |
| Regulars / Štamgasti    | Warm, and very Czech.                                                                              | Suggests drinking often, and has no natural singular for one group.                                                                                            |
| Circle / Kruh           | Clear, hints at privacy.                                                                           | Generic, no character, and Life360 is known for it.                                                                                                            |
| Nakama                  | Japanese for close companions, a sibling of the name Kiroku.                                       | Most people would need it explained, and it doesn't bend in Czech sentences.                                                                                   |

"Rounds" is out: it means something else in shared sessions already, and other drinking trackers use it as a name. "Club" and "team" sound organised or competitive.

**The plural in Czech.** "Party" is the right plural of "parta", but on a screen it reads as parties. The section on the Friends tab therefore uses the singular as a collective, "Parta", and other texts are written so that they don't need the plural.

No trademark register was searched. That's worth doing before the name goes into a store listing.

**One change per language.** The noun and its forms live in one object at the top of each language file. No other string spells it out. The server's push texts don't use it at all: they name the group itself ("Kuba invited you to Pivaři").

---

## 3. What others do

| Product      | Taken from it                                                                                                                     | Left behind                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Strava clubs | Owner, admin and member. The owner hands over before leaving. Private activities stay out. This week and last week, nothing else. | The leaderboard. Club posts in the main feed, their most common complaint. |
| Discord      | A link that can be reset.                                                                                                         | Expiry, use limits and permission grids. Too much for ten friends.         |
| WhatsApp     | Asking first. Its "who can add me to groups" setting had to be added because people were being added without a say.               | Adding people directly. A random new admin when the last one leaves.       |
| Duolingo     | Working together goes down better than leagues.                                                                                   | Leagues, streaks, reminders.                                               |
| Splitwise    | A group is a name, a picture and people. It takes seconds to make.                                                                | Not being able to leave with something open.                               |
| Garmin       | Nothing                                                                                                                           | Leaderboards that everybody on them is part of by default.                 |
| Fitbit       | Private groups of friends stayed when open groups and challenges were shut in 2023.                                               | Open groups.                                                               |
| Untappd      | Nothing                                                                                                                           | Badges for more check-ins.                                                 |
| Na pivo      | Seeing who's out, and joining at the table with a code.                                                                           | The 30-day ranking by beers.                                               |
| Dry Days     | Comparing alcohol-free days between friends.                                                                                      | Ranking them.                                                              |

The apps that track pub nights compare how much people drank. The apps that help people cut down compare alcohol-free days, if anything. Kiroku is the first kind of app, and takes the second kind's measure.

---

## 4. How it behaves

### 4.1 On the Friends tab

From the top: friend requests (as today), group invites waiting for an answer, the groups, then the friend list as today.

- **An invite** is one row: the group's tile, the group's name, "Kuba invited you", a round decline and a yellow **Join**. At most two show, then "and 1 more" opens the rest.
- **The groups** are one strip that scrolls sideways, so ten groups take the same room as one, and the friend list stays where it is. Each is a tile with the name under it. A red dot on the tile means a session is on in that group. The last tile is a plus with "New".
- **No groups**: no strip, no heading. One quiet line under the friend list, in the style of "Have a session code?", says "Going out with the same people? **Start a crew**". It's there with an invite waiting too, so an invite never stands between somebody and a crew of their own.
- The first time ever this is read, nothing is put in above a friend list that's already on screen. It's there on the next visit.

### 4.2 Making one

One screen: a name (1 to 30 characters), a tile, and **Create**. The next screen is the invite screen (§4.4), because a group of one isn't one yet. Leaving it leads to the group's page, with the browser's Back button too: the form is gone once the group is made. Whoever leaves before the server has answered stays where they went, and finds the group in the strip on the Friends tab.

### 4.3 The group's page

One screen, scrolled from the top:

1. **The tile, the name, and the people**: up to five photos in a stack and "7 people". Tapping them opens the members.
2. **A session that's on**, when there is one: its name, whose it is, who's in it, since when, and **Join**, or **Open** if you're in it.
3. **Start a session** (yellow) and **Invite** next to it. With a session on, Start becomes the quieter of the two, because joining is the likelier choice. If you're in the session that's shown, its card already has **Open**, so only Invite is left here. Alone in a new group, Invite is the yellow one. If the page can't be loaded, Start is still there (§4.8).
4. **This month** (§6): you, up to three more people, and "See everyone". With `GROUP_STATISTICS`, "Compare statistics" takes its place or stands next to it ([`group-statistics.md`](./group-statistics.md) §4.1).
5. **Sessions**: the same cards as on Home, only those of the members who are your friends, newest first. Your own aren't here: the page answers how the others are doing, and Home has your history. A session you shared with a friend shows once, as that friend's card. Until a friend has logged something the list is empty, and says so. A session shown as on (2) isn't repeated here.

When some members aren't your friends, one line says so once: "You're not friends with 2 people here, so you don't see their sessions or their month". It opens the members.

The three dots in the header open the settings (§4.7).

### 4.4 Inviting

The invite screen is the one shared sessions use: a card with the QR code, the link under it, **Share link**, and **Pick friends**.

- The link is `app.kiroku.cz/g/<code>`. The code has 10 characters, belongs to the group, and works until it's reset.
- Picking friends sends each of them an invite. Friends already in it or invited already are shown as such and can't be ticked.
- **Everyone in the group may invite.** Admins can limit that to themselves in the settings. That also resets the link, since the old one has been shared around, and the setting says so.
- Whoever sent an invite, and any admin, can take it back. An invite nobody answers lapses after 30 days.

### 4.5 Joining

Opening the link, or tapping an invite, leads to one screen. **Join** on an invite row opens it too, and never joins directly.

> 🦊
> **Join Pivaři?**
> 7 people. Kuba, Terka and 2 other friends of yours are in it.
> Everyone in the crew will see your name and photo. Your sessions stay with your friends.
> [Join] [Not now]

- Signed out, the screen shows the name and the picture only, and keeps the link through sign-up, as session links do.
- After joining, the group's page opens, but only while this screen is still in front. Somebody who has gone on to something else stays there: the join finishes quietly, and the group is in the strip on the Friends tab. It's the same for every screen of a group that waits for the server. A late answer never closes or covers what the user is doing now, least of all a live session.
- A link that was reset, a group that's gone, a person who was removed, and a block between the joiner and any member all get the same answer: "This link doesn't work any more. Ask for a new one." Nobody is told which. Somebody who opens the link signed out can work out that it's about them. That's accepted, as it is for session links.
- A full group says it's full.
- An invite that was answered or taken back says it's closed, and doesn't say which.
- Somebody who's only been invited can report the group from this screen, with a quiet **Report** under the text.

### 4.6 The members

A list like the friend list: the photo, the name, and "Owner", "Admin" or nothing. The owner has the crown that marks the host of a shared session. You come first, then the owner, the admins and the rest by when they joined.

- Tapping a friend opens their profile. Somebody who isn't your friend has **Add friend**, **Accept request** or "Request sent", and their row doesn't open anything.
- Three dots on a row offer block and report, and to admins what they may do (§5.2).
- Pending invites are at the bottom, with **Take back**. A member sees the ones they sent, admins see all.

### 4.7 Settings

- For admins: the name and tile, "Everyone can invite", reset the link.
- For everyone: "Compare my month" (§6.3), report the group, leave.
- For the owner: hand over, delete the group.

**Leaving** asks once: "Leave Pivaři? Nobody is told. You'll need an invite or the link to come back." The owner first picks who takes over, on a screen that says "Only the new owner is told" and has "Hand over and leave". The last person to leave ends the group, and the question says that.

**Deleting** ends it for everyone and removes the link and the pending invites. Sessions belong to people, not to the group, so nothing anybody logged is touched.

### 4.8 Starting a session with the group

**Start a session** opens one sheet: "Who's coming?" The members who are your friends are listed and ticked. Under them: "Everyone in the crew can see that it's on and join. Somebody who isn't your friend becomes one when they join." One button: **Start**.

Then, in this order:

1. The live session starts, as it does from Home. **This never waits for anything else, and works without a connection.** If a later step fails, you're in your session, and a message says the others couldn't be reached and that you can invite them from there.
2. The session becomes shared and shows on the group's page.
3. The ticked friends get today's session invite, with its push. With nobody ticked nobody is notified, and the session still shows on the page.

- If the host leaves and somebody else becomes the host, the session is taken off the page. The new host never agreed to show it, and can put it back.
- Joining from the group's page goes through the join screen shared sessions have. Somebody who isn't friends with the host becomes one there, after the same clear question as today.
- If you already have a live session of your own, the button says **Bring the crew in** and shares that one. If that session is private, the sheet says: "Your session is private. The crew will still see that it's on." The copy in your calendar stays private.
- If you're in a session that isn't on this page, somebody else's, the button says **Open your session**.
- Nobody gets a push without being ticked by a person. The session appearing on the page is silent.
- When it ends, it's gone from the page. What people logged is in the feed below.

**In the other direction**, the invite picker of any shared session gets the groups as chips over the friend list. Tapping "Pivaři" ticks everyone in it who can be invited.

This needs `SHARED_SESSIONS` as well. Without it neither the button nor the chips are shown, and the group's page has everything else.

### 4.9 Without a connection

The page, the members and the comparison show what was loaded last. Everything that changes a group needs a connection, as with shared sessions, and its buttons are off without one. Starting a session is the exception (§4.8).

---

## 5. Who sees what

### 5.1 The rule

**Being in a group together shows a name and a photo. Being friends shows the rest, by the settings that exist. The comparison is for friends who both agreed to it.**

| What                                   | Friend in the group                      | Member who isn't a friend                      | Outside the group                       |
| -------------------------------------- | ---------------------------------------- | ---------------------------------------------- | --------------------------------------- |
| Name, photo, role                      | yes                                      | yes                                            | no, except to friends who open the link |
| Sessions, photos, calendar, "live now" | as today, by their settings              | **no**                                         | as today                                |
| A session started with the group       | that it's on, whose it is, friends in it | that it's on, whose it is, and how many are in | no                                      |
| Alcohol-free days, usual drink         | if both compare                          | **no**                                         | no                                      |
| Units, drinks, times, places           | in the calendar, as today                | **no**                                         | as today                                |

Units, drinks and sessions are also next to each other's in the comparison of [`group-statistics.md`](./group-statistics.md), for friends who both said yes to that.

Why friendship stays the gate: a session's setting says "friends" or "private". If a group showed "friends" sessions to somebody who isn't a friend, the setting would stop meaning what it says, and it would do so for sessions logged years before the group existed. The comparison follows the same gate because a count that's looked at every day gives away the days: "1 of 1" on Tuesday and "1 of 2" on Wednesday name the evening. Friends see those days in the calendar already. Others mustn't.

The settings that exist keep working, and always win:

- **A private session** isn't in the feed and isn't counted in the comparison.
- **"Hide from all friends"** takes a person out of the comparison in every group, and the switch in the group says why it's off.
- **Hidden from one friend**: those two don't see each other in the comparison. It goes both ways, so nobody can look without being seen.
- **A block**: the two don't see each other anywhere in the group, and neither is told. If the one who blocks may remove the other (§5.2), the other is also removed.
- **A banned account** isn't shown to anyone.

### 5.2 What each role may do

|                                                          | Member          | Admin   | Owner       |
| -------------------------------------------------------- | --------------- | ------- | ----------- |
| See the page, start a session, compare, leave            | yes             | yes     | yes         |
| Invite                                                   | if everyone may | yes     | yes         |
| Invite somebody back who was removed                     | no              | yes     | yes         |
| Take back an invite                                      | their own       | any     | any         |
| Change the name and tile, who may invite, reset the link | no              | yes     | yes         |
| Remove people                                            | no              | members | anyone else |
| Make and unmake admins                                   | no              | no      | yes         |
| Hand over, delete                                        | no              | no      | yes         |

An admin can't remove another admin, so two admins can't fight over a group.

**When the owner goes without choosing** (their account is deleted or banned, or they left without naming somebody), the group goes to the admin who joined first, or to the member who joined first if there's no admin.

### 5.3 Pressure to join

A group can be used to watch somebody: a parent, a partner, a coach. Three things keep that from working. Joining shows nothing about anybody's drinking. The comparison goes both ways, except that somebody who only compares the month is named to those who compare more ([`group-statistics.md`](./group-statistics.md) §4.5). Leaving, and switching the comparison off, takes one tap and is silent.

---

## 6. Comparing

### 6.1 The problem

A comparison raises whatever it counts. In a walking trial, competing added about 920 steps a day over the control group, and a shared team goal about 640. Put drinks on the board, and the board pushes drinks. There's a second reason: Google Play forbids the "favorable portrayal of excessive, binge or competition drinking", and Apple refuses apps that encourage excessive drinking (guideline 1.4.3). A table of who had the most is a drinking competition with a scoreboard, whatever the text around it says.

No study of a drinking leaderboard among friends turned up, for or against. What follows is reasoning from nearby evidence, and the evidence is linked in §12.

Hiding everything isn't the answer either. Friends in Kiroku already see each other's units in the calendar and on the feed's cards. The harm isn't in the number. It's in the lining up.

**So: the group never lines up amounts.** Not units, not drinks, not sessions, not hours. They stay on each person's own page and cards, one person at a time, where friends see them today.

That holds for the month. The comparison of [`group-statistics.md`](./group-statistics.md) does line them up, for whoever agreed to that apart from this (C1 there), and keeps the rest of what's below: no ranking, no totals and no verdicts.

### 6.2 What it shows

**Alcohol-free days.** Each person's count for the month, of the days that are over: "19 of 22". It's the one number in the app where more isn't more drinking.

**Not ranked.** You're first, everyone else is in alphabetical order, whatever the counts. No places, no medals, no colour for good or bad, and no bar or column of numbers that sorts people for the eye: the days stand in the small text under each name, and the right side of the row has the drink. There are two reasons:

- **An unlogged day looks like an alcohol-free day.** A ranking would be won by not logging, and logging is what the app is for. Leaving a drink out still makes a number look better. Without a ranking there's less to gain.
- **A ranking has a last place.** The person at the bottom of this one is the person who drinks most often, named in front of their friends. That's shaming, and it doesn't help them.

**Nothing logged.** Somebody with nothing counted this month or last has no number, only "Nothing logged". Otherwise the best row on the page would belong to whoever stopped using the app.

**Everyone's usual.** The kind of drink each person logged most this month. It's what friends actually tease each other about, and it says nothing about how much. On the right of the row it's just "Beer". It shows from three logged days on, so that it's a habit and not one evening. Small and large beer count together, and so do weak and strong shots. "Other" is never anybody's usual.

**What the crew drinks.** On the month's own screen, the usuals added up: "Beer: 4 people · Wine: 2 people · Cocktails: 1 person". It counts people, not drinks, and the text says so, because a bare number reads as drinks.

**Your own month, to you only.** Under your own row: "By this day last month: 17". Only you see it. It's worded the same whether it went up or down.

**This month and last month**, nothing further back here. Earlier periods are in [`group-statistics.md`](./group-statistics.md). On the 1st this month has no days yet, so last month is open.

Amounts are one tap away: a row opens that friend's profile, with their month as friends see it today.

### 6.3 Saying yes

Until you say yes, the section has no numbers, only an offer:

> **How's everyone's month?**
> Compare alcohol-free days and everyone's usual drink with your friends in the crew.
> Friends here who compare, now or later, will see how many alcohol-free days you had this month and last, and what you drink most. Never how much, or where.
> [Compare my month] [Not now]

- Friends could count these days in your calendar already. Being put in a list next to others is still a choice of its own. It isn't part of joining, and nothing is ticked in advance: a log of drinking is health data in the sense of the GDPR as we read it, and agreeing to share it has to be a separate, clear act.
- **"Not now" folds it away** into one quiet line, "Compare months with friends", on that device and for that group. So does stopping. An offer that's back on every visit is pressure to share health data.
- It's per group. Leaving ends it, and coming back starts without it.
- The offer shows once a friend of yours is in the group. Before that there's nobody to compare with.
- **Stopping always works**, also while you hide from all your friends. Hiding takes your row away by itself, and the switch still shows what you agreed to.
- "What the crew drinks" shows from two people up.
- Switching it off takes your row away from everyone, also from phones that have already loaded it, and the others' numbers from yours.
- The server keeps when you agreed and when you stopped.

### 6.4 What was considered and dropped

| Idea                                 | Why not                                                                                                                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ranking by units, drinks or sessions | §6.1.                                                                                                                                                                                                                                                              |
| Ranking by fewest units              | Won by not logging, and the last place is the same shaming.                                                                                                                                                                                                        |
| Biggest night, longest session       | Rewards the most dangerous way to drink.                                                                                                                                                                                                                           |
| The group's total units              | Reads as a score to beat. No single person is exposed, and the group still pushes.                                                                                                                                                                                 |
| You against the group's average      | Feedback like this lowers drinking a little when the average is lower than people think (about one drink a week in student trials). Inside a group that drinks a lot, it tells everyone that a lot is normal. And in a group of four an average gives people away. |
| Which weekdays the crew takes off    | The same average in another form: "nobody here takes Fridays off". With three people it also gives the third one away.                                                                                                                                             |
| A bar, or the numbers in a column    | It sorts the list for the eye, and the ranking is back. [`group-statistics.md`](./group-statistics.md) has both, in the order of names, for whoever agreed to it (C1).                                                                                             |
| Each month as a strip of days        | Filled days read as a score, whichever kind is filled.                                                                                                                                                                                                             |
| Streaks of alcohol-free days         | A streak that breaks is visible to everyone, and a broken streak is a known moment for giving up.                                                                                                                                                                  |
| "More than usual", "less than usual" | "More than usual" next to somebody's name is a comment on their drinking. Leaving it blank says the same thing.                                                                                                                                                    |
| Evenings out together                | Friendly, but it makes a month with fewer evenings out look like a failure. The feed shows shared evenings without counting them.                                                                                                                                  |
| Comparing with everyone in the group | §5.1: a daily look gives away the days to people who aren't friends.                                                                                                                                                                                               |
| A goal together                      | The best of the ideas not built (§11).                                                                                                                                                                                                                             |

### 6.5 How it's counted

- **A day counts as logged** when the drinks of the sessions that may be counted add up to more than 0 of the owner's units, as in Statistics. Deleted drinks and empty sessions count for nothing.
- A session is filed under the day it started, in the session's own time zone, else in its owner's, as in the calendar.
- **Private sessions aren't counted**, also not in your own row, so you see what others see. The note under the list says so: "Days with nothing logged. Private sessions aren't counted."
- **Today isn't counted** until it's over, so nobody's evening is a free day at noon. Which month is current and which days are over goes by the reader's time zone, for every row.
- So a number here can differ from the month card on a profile, which includes today and, for yourself, private sessions.
- **The usual** is decided by the number of drinks. On a tie, the kind logged most recently.

---

## 7. Notifications

Built on the notification system ([`notifications.md`](./notifications.md)). Its rule N8 holds: nothing nudges towards drinking.

| Kind                  | Who gets it                                        | Push | List                                                   | A tap opens     | Subject                  |
| --------------------- | -------------------------------------------------- | ---- | ------------------------------------------------------ | --------------- | ------------------------ |
| `group_invite`        | the person invited                                 | yes  | Waiting for you: Join (opens the join screen), decline | the join screen | the group                |
| `group_member_joined` | who invited them; for a link, the owner and admins | no   | yes                                                    | the group       | the group and the joiner |
| `group_role_changed`  | the person who was made an admin or the owner      | no   | yes                                                    | the group       | the group                |

- `group_invite` has its own switch in Settings > Notifications (`push_group_invites_enabled`), on by default.
- The waiting row comes from the pending invite itself, so it goes away wherever it's answered.
- **Only builds that have groups are notified.** `GET /v1/groups` leaves a stamp on the person, and only builds with the flag on call it. Without the stamp the invite waits silently.
- After a decline, a new invite to the same group within 30 days sends no push.
- Rows about a group you're no longer in aren't shown.
- An invite into a session started from a group is the existing `session_invite`.
- **Silent**: leaving (only the new owner hears of it, when an owner leaves), being removed, no longer being an admin, a declined invite, a changed name, somebody joining or leaving the comparison, a session starting on the group's page.

---

## 8. Contract

The server side is in `kiroku-api`. Every route is under `/v1/groups`, needs a signed-in user unless it says otherwise, and answers in the usual envelope with `onyxData`.

### 8.1 Stored

```ts
// groups/{groupId}: the one source of truth. Changed only in a transaction on this path.
type GroupDoc = {
  name: string;
  icon: string; // a key such as "fox", /^[a-z][a-z0-9_]{0,23}$/. The app maps it to an emoji
  created_at: number;
  members_can_invite?: false; // absent means true
  invite_code?: string;
  members: Record<
    UserID,
    {
      role: 'owner' | 'admin' | 'member';
      joined_at: number;
      shares_month_at?: number; // when they agreed to compare. Absent means they don't
    }
  >;
  invites?: Record<UserID, {invited_by: UserID; invited_at: number}>;
  sessions?: Record<DrinkingSessionId, {host_id: UserID; added_at: number}>; // one per host, ten at most
};

// group_invite_codes/{code}: groupId. Trusted only while the group's invite_code points back
// user_groups/{uid}/groups/{groupId}: joined_at
// user_groups/{uid}/invites/{groupId}: {name, icon, invited_by, invited_at}
// user_groups/{uid}/removed_from/{groupId}: when (closes the link to them)
// user_groups/{uid}/declined/{groupId}: when (no push for 30 days)
// user_groups/{uid}/consents/{groupId}: {agreed_at, stopped_at?, version: 1}. Version 2 is in group-statistics.md §7.1
// user_groups/{uid}/seen_at: last GET /v1/groups
```

- **The group decides, the per-person index follows.** The index entry is written **before** the membership transaction and taken back if that's refused. On leaving it's deleted **after**, in a transaction on that one value that only deletes the `joined_at` it removed. So the index always holds at least the real memberships, and a late delete can't take a newer one. `invites` does the same with `invited_at`. `removed_from` is written before the removal.
- **A read repairs**: an index entry without a membership is dropped.
- **Nobody who left is named in a group.** Leaving or being removed takes the invites somebody sent and the sessions they put on the page with them.
- **Its own root, not `users/{uid}`**, because a write that arrives just after an account was wiped would leave a stub there that blocks signing up again. Creating and joining need a finished account.
- **40 members at most**, checked in the join's transaction. An invite can be sent while members and pending invites are under 40. It lapses after 30 days and is dropped by the next change or read.
- **20 groups per person** is checked before the join. Two joins at the same moment can pass it, and that's accepted.
- Pruning in a read is a transaction too. A plain write to a group deleted meanwhile would leave a stub.
- Ids: a push id, `/^[A-Za-z0-9_-]{20}$/`. Code: 10 characters in the friend invite code's alphabet, `/^[2-9a-kmnp-z]{10}$/`. Name: trimmed, one line, control and format characters stripped, 1 to 30 code points, through `containsProfanity`.
- All of it is closed to clients in the database rules.

### 8.2 On the wire

```ts
// groupList: `set` whole by GET /v1/groups, `merge`d by later changes
type GroupList = {
  groups: Record<
    GroupID,
    {
      name: string;
      icon: string;
      role: GroupRole;
      friend_ids: Record<UserID, true>; // members who are the reader's friends
      has_session: boolean; // checked against the sessions when read
    }
  >;
  invites: Record<
    GroupID,
    {name: string; icon: string; invited_by: UserID; invited_at: number}
  >;
};

// groups_{groupId}: `set` whole by GET /v1/groups/{id}, `merge`d by later changes
type Group = {
  id: GroupID;
  name: string;
  icon: string;
  created_at: number;
  members_can_invite: boolean;
  members: Record<UserID, {role: GroupRole; joined_at: number}>;
  member_profiles: Record<UserID, {display_name: string; photo_url?: string}>;
  invites?: Record<UserID, {invited_by: UserID; invited_at: number}>; // all for admins, their own for a member
  shares_month: boolean; // the reader's own choice, as stored
  shares_statistics?: 'days' | 'amounts'; // the same for group-statistics.md
  sessions?: Record<
    DrinkingSessionId,
    {
      name?: string;
      start_time: number;
      timezone?: string;
      host_id: UserID; // always a member of the group
      member_ids: UserID[]; // the host, and those in it whose live session the reader may see today
      other_count: number; // everybody else in it
      is_member: boolean; // whether the reader is in it
    }
  >;
};
```

- **A group is shown only if `groupList` has it.** A `groups_{id}` without a `name` counts as not loaded: a change can land before the first read, or after the group was left.
- The app reads `GET /v1/groups` at app open, on reconnect, and when the Friends tab gets focus, at most once a minute. Then it removes every `groups_`, `groupFeed_`, `groupMonths_` and `groupStatistics_` whose id isn't in the answer. On a 404 for one group it reads the list again.
- The page reads its group on focus, and every 60 seconds while a session is on. Somebody joining that session isn't announced to the group.
- **One filter for reads and changes alike.** Every user id sent to a reader goes through it: `members`, `member_profiles`, `invites` (both the invited and `invited_by`), `sessions`, `people`. Banned people, and people blocked in either direction with the reader, never go out. A change naming somebody isn't sent to a member who has a block with them.
- A profile of somebody who's only invited goes to readers who see that invite, and to nobody else.
- A change reaches the other members as a small `merge`. Somebody who's no longer in it gets `null` for `groups_{id}`, `groupFeed_{id}`, `groupMonths_{id}`, `groupStatistics_{id}` and their `groupList` entry. Somebody who may no longer see all invites gets the others as `null`.

### 8.3 Routes

| Route                                  | Body                                  | Who                          | Does                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------- | ------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /`                                |                                       |                              | `set groupList`. Stamps `seen_at`.                                                                                                                                                                                                                                                                                                                    |
| `POST /`                               | `{group_id, name, icon}`              |                              | Creates. The app makes the id, so sending it twice creates one group. An id that isn't the caller's is a 409.                                                                                                                                                                                                                                         |
| `GET /{id}`                            |                                       | member                       | `set groups_{id}`. Checks which sessions are still on.                                                                                                                                                                                                                                                                                                |
| `POST /{id}/update`                    | `{name?, icon?, members_can_invite?}` | admin, owner                 | Also updates the pending invites' name and icon. Switching `members_can_invite` off resets the code.                                                                                                                                                                                                                                                  |
| `POST /{id}/delete`                    |                                       | owner                        | Ends the group for everyone, with its code and invites.                                                                                                                                                                                                                                                                                               |
| `GET /{id}/code`                       |                                       | who may invite               | Sidecar `groupCode: {code}`. Made on first use. Never stored in Onyx.                                                                                                                                                                                                                                                                                 |
| `POST /{id}/code/reset`                |                                       | admin, owner                 | A new code. The old one stops at once.                                                                                                                                                                                                                                                                                                                |
| `POST /{id}/invites`                   | `{user_ids}` (1 to 39)                | who may invite               | Sidecar `groupInvites: Record<uid, 'invited' \| 'already_invited' \| 'already_member' \| 'unable'>`. `unable` covers: not a mutual friend, a block with any member, banned, no account, removed (unless an admin invites). A member who isn't an admin gets `already_invited` only for their own invite or a mutual friend's, and `unable` otherwise. |
| `POST /{id}/invites/withdraw`          | `{user_id}`                           | inviter, admin, owner        | For anybody else it's a 200 that changes nothing, whether or not there's an invite, so nobody can find out who's been invited.                                                                                                                                                                                                                        |
| `GET /{id}/invite`                     |                                       | the invited person           | Sidecar `groupPreview`, as for a signed-in code.                                                                                                                                                                                                                                                                                                      |
| `POST /{id}/invites/respond`           | `{accept}`                            | the invited person           | Joins, or drops the invite. Accepting into a full group is a 409 `full`, and the invite stays.                                                                                                                                                                                                                                                        |
| `GET /code/{code}`                     |                                       | anyone, signed out too       | Sidecar `groupPreview: {name, icon}`.                                                                                                                                                                                                                                                                                                                 |
| `GET /code/{code}/preview`             |                                       | signed in                    | Sidecar `groupPreview: {name, icon, member_count, friend_ids, group_id?}`. `group_id` only for a member. The count is after the reader's own filter.                                                                                                                                                                                                  |
| `POST /join`                           | `{code}`                              |                              | Joining a group you're in already succeeds.                                                                                                                                                                                                                                                                                                           |
| `POST /{id}/leave`                     | `{successor_id?}`                     | member                       | Without a successor the server picks (§5.2). The last one out ends the group.                                                                                                                                                                                                                                                                         |
| `POST /{id}/members/remove`            | `{user_id}`                           | by §5.2                      |                                                                                                                                                                                                                                                                                                                                                       |
| `POST /{id}/members/role`              | `{user_id, role}`                     | owner                        | `owner` hands over, and the old owner becomes an admin.                                                                                                                                                                                                                                                                                               |
| `POST /{id}/compare`                   | `{share, statistics?}`                | member                       | §6.3. With `statistics` next to it, [`group-statistics.md`](./group-statistics.md) §7.2.                                                                                                                                                                                                                                                              |
| `GET /{id}/month`                      |                                       | member who compares          | §8.4.                                                                                                                                                                                                                                                                                                                                                 |
| `GET /{id}/feed?limit=&before=`        |                                       | member                       | As `GET /v1/feed`, over the members who are the caller's friends. Onyx key `groupFeed_{id}`, sidecar `feedPage`.                                                                                                                                                                                                                                      |
| `POST /{id}/sessions`                  | `{session_id, leave_session_id?}`     | the session's host, a member | Makes the caller's own live session shared if it isn't, gives it a join code, and shows it on the page. Passes on the refusals of sharing.                                                                                                                                                                                                            |
| `GET /{id}/sessions/{session_id}/code` |                                       | member                       | Sidecar `joinCode`, read when Join is tapped.                                                                                                                                                                                                                                                                                                         |
| `POST /{id}/report`                    | `{reason, description?}`              | member or invited            | Stored in `reports` with the group's id, its name and icon at that moment, and its owner.                                                                                                                                                                                                                                                             |

- Creating, joining and accepting answer with `set groups_{id}`, a `merge` of `groupList`, and a sidecar `groupId`.
- **404**, one body for all: a group the caller isn't in, an unknown id, a code that doesn't work, somebody who was removed, a block, a target who's gone or hidden from the caller.
- **403**: something the caller's role doesn't allow.
- **409** with `reason`: `full`, `too_many_groups`, `not_sharing`, `session_not_live`, and what sharing a session answers today. Every 404 reason is checked first.
- **400**: a bad name, icon or id, with `reason` `name_language` or `name_invalid` for a name. A name that shows nothing is refused.
- **429** with `Retry-After: 1`: too many changes to one group at the same moment.
- Doing the same thing twice succeeds and changes nothing.
- **Limits per person and minute**: create 5, invite 10, join and respond 10, code lookups 20 (and per address), month 20, statistics 20, feed 60, one group 60, the rest 30.

### 8.4 The month

```ts
// groupMonths_{groupId}: always `set` whole
type GroupMonths = {current: GroupMonth; previous: GroupMonth};
type GroupMonth = {
  month: string; // 'YYYY-MM'
  days: number; // days of the month that are over
  people: Record<
    UserID,
    {
      free_days?: number; // of those days, the ones with nothing logged
      usual?: 'beer' | 'wine' | 'cocktail' | 'shot';
      nothing_logged?: true; // nothing in either month, so there's no count
    }
  >;
  /** The reader's own count by the same day a month earlier. Only in `current` */
  own_before?: {days: number; free_days: number};
};
```

- `people` holds the reader and every member who compares and with whom the friend gate holds **in both directions**: friends, neither hides from the other or from everyone, no block, no ban.
- One bounded query by `start_time` per person, over both months and a day on each side, 16 at a time. A person's counts are kept in memory for ten minutes, the reader's own never. The gates are read every time.
- A person whose read fails is left out. It isn't shown as zero.
- **Whenever somebody loses sight of a row** (switching off, leaving, being removed, a block, hiding), `groupMonths_{id}` is set to `null` for everyone affected, the person who acted included. The app reads it again when the page is open.
- `own_before` is left out when it would lie before the person's first session. "By this day" stops at the last day of a shorter month.

### 8.5 What other routes do

Wherever `groupMonths_{id}` goes `null` below, `groupStatistics_{id}` does too ([`group-statistics.md`](./group-statistics.md) §7.3).

| Event                                | Does                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Block                                | Drops group invites between the two. In every group they share where the one who blocks may remove the other, the other is removed. In the rest, each one's entry goes `null` for the other, and so do both `groupMonths_{id}`. To the other person it reads as somebody leaving.      |
| Unblock                              | Nothing. The next read shows them.                                                                                                                                                                                                                                                     |
| Unfriend                             | Drops group invites between the two. `groupMonths_{id}` and the `friend_ids` entries go `null` for both.                                                                                                                                                                               |
| Becoming friends                     | Nothing. The next read has it.                                                                                                                                                                                                                                                         |
| Hiding from all friends, or from one | `groupMonths_{id}` goes `null` for the caller and for whoever loses the row.                                                                                                                                                                                                           |
| A ban                                | Nothing at once. A banned owner is replaced at the next change or read.                                                                                                                                                                                                                |
| **Closing an account**               | Before the user's record is wiped: leave every group in the index, hand over what they own, end the groups they're alone in, drop invites to and by them. `user_groups/{uid}` is wiped with the rest. If this fails the closing fails and can be tried again, as with shared sessions. |

### 8.6 Flags

- `GROUPS` gates every surface, every read and the join link. Off: the link says "Not available yet", as session links do.
- **`GROUPS` has to be on by default in the build before links are shared with people who don't have the app.** Somebody who's signed out gets no remote flags, only the build's defaults. As long as groups are turned on by a remote override or an experiment, `/g/<code>` tells them that crews aren't available, and the code isn't kept through sign-up. So the order is: the build with the default on, on the web and in the stores, and only then links to people outside the app. Until then, links are for people who are signed in and have the flag.
- The start button, the live sessions and the chips also need `SHARED_SESSIONS`.
- The feed on the group's page also needs `SESSION_FEED`.
- The API has no flag. It goes to production before a build that needs it.
- The link also needs the iOS association file (web deploy) and the Android manifest entry (native build).

---

## 9. Look

It's built from what the Friends tab and the shared session screens use. Sizes in points on a 393 wide screen.

### 9.1 The tile

A square with rounded corners (30% of its size), `theme.cardSoftBG` behind, the emoji centred at half the tile's size. People are round, groups are square. Sizes: 72 on the group's page and when joining, 60 in the strip, 52 in rows, 28 in chips.

24 pictures to choose from: animals, food, sport, music, weather, and a beer, a glass of wine and a coffee among them. A new group starts with a random one that isn't a drink. An unknown key shows the name's first letter in 700.

### 9.2 The strip on the Friends tab

| Part       | Value                                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Heading    | `FriendListSectionHeader`, "Crews · 2" (Czech "Parta · 2")                                                                   |
| Tiles      | 60, 14 between them, 16 at both ends, scrolling sideways without a bar                                                       |
| Name       | 12/16, `theme.text`, one line, centred in 72, 6 under the tile                                                               |
| Session on | a 12 dot in `theme.danger` with a 2 ring in `theme.appBG`, on the tile's top right corner                                    |
| New        | a tile with a 20 plus in `theme.icon`, "New" under it in `theme.textSupporting`                                              |
| Invite row | as `UserOverview`: 72 high, 52 tile, 14 gap, name 15/20 bold, "Kuba invited you" 13/18, round decline 28, yellow **Join** 28 |

### 9.3 The group's page

| Part             | Value                                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header           | `HeaderWithBackButton`, the group's name as the title, three dots on the right                                                                                                                                            |
| Top              | the 72 tile on the left, to its right the photos (28, overlapping by 8, ring 2) and "7 people" 13/18 under them, a small arrow at the end                                                                                 |
| Buttons          | side by side, 48 high: **Start a session** takes the room, **Invite** is as wide as its text                                                                                                                              |
| Session on       | a card (`theme.cardSoftBG`, radius 12, 12 inside): the red live badge, name 15/20 bold, "since 18:47 · Kuba, Terka and 2 more" 13/18, the time first so that long names can't push it out, the yellow button on the right |
| Section heading  | `FriendListSectionHeader`                                                                                                                                                                                                 |
| Row in the month | 56 high, photo 36, 12 to the text, name 15/20 bold, under it "19 of 22 alcohol-free days" 13/18 in `theme.textSupporting`; on the right the drink's icon 14 and "Beer" 13/18                                              |
| The offer        | a card as above: the title 15/20 bold, the text 13/18, the button under it                                                                                                                                                |
| Feed             | `SessionFeedCard` as on Home                                                                                                                                                                                              |

Every number has the same size, weight and colour.

### 9.4 The month's own screen

"This month" and "Last month" as the app's top tabs, "What the crew drinks" as a row of drink icons with the number of people, everybody's row, the note (§6.5), and "Stop comparing" as a quiet link at the end.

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
- **An admin command** in `kiroku-cli` to rename or delete a reported group. Needed before the flag goes on for everyone.

---

## 12. Sources

- Competing and working together in a walking trial (STEP UP): [Patel et al., 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6735420/)
- Feedback about how one's drinking compares: [Cochrane review of social norms interventions](https://www.cochrane.org/evidence/CD006748_social-norms-interventions-are-not-effective-enough-their-own-reduce-alcohol-use-or-misuse-among) (2015), and the [Drink Less app trial](https://pmc.ncbi.nlm.nih.gov/articles/PMC5847600/) (2018), which found no significant effect
- Being told you're below average can pull you up, shown for household energy, not for alcohol: [Schultz et al., 2007](https://doi.org/10.1111/j.1467-9280.2007.01917.x)
- [Google Play: Tobacco and Alcohol](https://support.google.com/googleplay/android-developer/answer/9878810?hl=en), [App Review Guidelines, 1.4.3](https://developer.apple.com/app-store/review/guidelines/)
- Consent has to be a separate, active choice: GDPR, Articles 4(11), 7 and 9
