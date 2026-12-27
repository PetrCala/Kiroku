# Joined sessions

People who drink together each keep a session of their own, and the sessions are linked. There's no host and no common list. Friends see the evening as one entry in the feed, made of everybody's own.

It's an alternative to shared sessions ([`sessions-v2.md`](./sessions-v2.md) §4 to §7), built next to them so the two can be compared. Everything is behind `JOINED_SESSIONS`, which is off in every build. Shared sessions don't change.

---

## 1. The idea

Petr, 2026-12-26:

> there is no one headmaster to the session, but everyone has their own session in a way, and these are just combined on the feed, and allow round logging. that is, similar to strava. each user cares mostly about their own session, but they are marked as joined, and appear as such on the feed

|                           | Shared session                                      | Joined sessions                                         |
| ------------------------- | --------------------------------------------------- | ------------------------------------------------------- |
| What's stored             | One document everybody logs into, a copy per person | Everybody's own session, plus a small link between them |
| Who runs it               | The host: ends it, renames it, removes people       | Nobody. Everybody runs their own                        |
| Start and end             | One for everybody                                   | Each person's own                                       |
| Name, caption, photos     | One name, no photos yet                             | Each person's own, photos included                      |
| A round                   | One entry per person in the common list             | A drink in each person's own session                    |
| Drinks nobody has claimed | On the table until somebody claims them             | There are none (§5.3)                                   |
| Leaving                   | You stop seeing the session, your copy ends         | Your session goes on as it was, only the link goes      |
| Joining somebody          | Makes you friends with the host                     | Changes nothing about who your friends are              |
| Who sees your drinks      | Everybody in the session, and your friends          | Whoever could see your session anyway                   |
| Joining afterwards        | Not possible                                        | Possible (§4.4)                                         |

## 2. Decisions

Petr asked for the first three, and later for J14 to J16. The rest are proposals that stand unless he changes them.

| #   | Decision                  | Choice                                                                                                                                                               |
| --- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1  | Whose session             | **Everybody's own.** The link says they were had together and nothing more.                                                                                          |
| J2  | Host                      | **None.** Everybody in it can invite. Nobody can end, rename or delete somebody else's session, or take somebody else out.                                           |
| J3  | Rounds                    | **One person logs, everybody gets the drink in their own session.**                                                                                                  |
| J4  | Linking                   | **Only by saying yes.** You join with a code or accept an invite. Nothing is linked from time and place, which is what people disliked most about Strava's grouping. |
| J5  | Friendship                | **Joining doesn't make anybody friends.** Without a host there's nobody to befriend, and nothing about your history opens up. "Add friend" is one tap away.          |
| J6  | Who sees what             | **Each entry follows its owner's visibility.** A joint entry shows the parts you could open on their own, and doesn't hint at others.                                |
| J7  | A round drink             | **It's yours the moment it lands.** Edit or remove it like any other. Whoever logged the round can take it back.                                                     |
| J8  | Leaving                   | **Any time, during or after, and it costs nothing.** Your session keeps every drink.                                                                                 |
| J9  | Joining after the evening | **Yes, by invite.** Many sessions are entered the day after.                                                                                                         |
| J10 | One link at a time        | **A session is in one link at most.** Joining another asks first, then moves you.                                                                                    |
| J11 | The table and claims      | **Not here** (§5.3).                                                                                                                                                 |
| J12 | Totals                    | **No total for the group and no order by units**, in line with "a diary, not a contest" (feed decision F8).                                                          |
| J13 | Both flags on             | **Inviting asks which kind you want.** That's for comparing the two, and goes when one of them does (§9).                                                            |
| J14 | Look                      | **A row each, everywhere** (look A in §8): in the feed, on the page and on the live screen.                                                                          |
| J15 | Others' numbers live      | **On the live screen, under your own**, and only for people whose session you could open anyway (§8.3).                                                              |
| J16 | The Round button          | **To the left of Add**, in shared sessions too, because it's the same button.                                                                                        |

## 3. Data

### 3.1 The link

```ts
// joined_sessions/{joinedId}, written only by the server
type JoinedSession = {
  members: Record<UserID, JoinedMember>;
  join_code?: string;
  created_at: number;
};

type JoinedMember =
  | {
      status: 'active';
      session_id: DrinkingSessionId; // that person's own session
      joined_at: number;
      joined_via: 'start' | 'code' | 'invite';
    }
  | {status: 'invited'; invited_by: UserID; invited_at: number};
```

Each linked session carries `joined_id: string`, set only by the server. **Somebody is in the link when both sides say so**: the link names the session and the session names the link. A member whose session is gone, or names another link, is treated as not there. So a write that half fails, or a session deleted by a path that knows nothing of links, leaves nothing to repair.

There's no copy of anybody's drinks, times or name in the link.

### 3.2 A round drink

A round drink is an ordinary entry of the person who drinks it: `author_uid` and `target_uid` are theirs. Statistics, the calendar, the watch and older app versions read it like any other. Two fields say where it came from:

```ts
type SessionEntry = {
  // ...
  round_id?: string; // as in shared sessions
  poured_by?: UserID; // who logged the round, on a drink that somebody else logged
  round_targets?: Record<EntryId, UserID>; // on the logger's own drink: who else got one
};
```

Friends don't receive `joined_id`, `poured_by` or `round_targets` on a session they read.

### 3.3 What the app holds

- `joinedSessions_<joinedId>`: the link as its members get it, with `member_profiles` (name and photo), `ended_at` on a member who has ended their session, and `join_code` while somebody is still out.
- `userDataList[uid].joined_invites`: invites waiting for an answer.
- `joinedEntries_<joinedId>`: the parts of the link the user can see, the names of the people whose part they can't, and `as_of`, the time of all that. The page and the live screen read it, and pushes keep it current for the people in the link (§7.1).

### 3.4 What's shared with shared sessions

| Reused                                                                                | Separate                                                                            |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Join codes: one pool, the same 6 characters, link `s/<code>`, QR code and code screen | The link's own document, so nothing that reads shared sessions meets a new kind     |
| The invite, join, member and friend picker screens' building blocks                   | Invites have their own place, so an older app never offers one it can't answer      |
| The Round button, and the round op with its payload                                   | What the server does with it: it writes to people's own sessions                    |
| Limits: 40 people, the same limits on joins and invites                               | Nothing is promoted, moved or claimed                                               |
| The op queue, idempotency and refusal codes                                           | The live screen takes in drinks from your own stored session, not a common document |

## 4. Flows

### 4.1 Start together

During a session, tap the people button in the header. You get the QR code, the code, the link and your friends to pick from. The first of those makes the link, with you in it. Your session doesn't change.

### 4.2 Join one that's running

By code, link, QR code or invite. The screen names whoever shared the code or sent the invite, and how many are in it.

- **With a session running**, that session is linked, as it is. There's no "move your drinks or keep them separate", because nothing moves.
- **Without one**, joining starts yours.
- **In another link already**, the app says you'll leave it and asks. If you're the only one in it, it doesn't ask.
- **In a shared session**, you have to leave that first, and the screen says so. The other way round is the same: moving a session into a shared one takes it out of its link, so you leave the others first.

The code works while at least one person's session is running.

### 4.3 Leave

"Leave" is in the people list, and afterwards on the joint page. Your session goes on with every drink in it, rounds from others included, and stops being shown with theirs. You can come back with the code or an invite.

When one person is left, the link stays, so others can still join. It's shown as an ordinary session.

Nobody can take anybody else out. If you block somebody, neither of you gets the other's rounds and neither sees the other's part.

### 4.4 Join afterwards

On the page of a session of yours that has ended: "Add people you were with". Pick friends, and they get an invite. An invite sent during the evening and not answered becomes the same thing.

The person invited picks which of their own sessions it was. Sessions within 24 hours of yours are offered, the closest first. A private one says "Only you", and is only chosen already when there's no other. If they have none, "Add this evening" makes one with the same day and times, and opens it so they can add their drinks.

An invite waits 7 days. Whoever sent it can take it back, and leaving takes back the ones you sent.

An invite says how things were when it was sent, and nobody tells it when the evening ends. So one sent during the evening is taken to be about people who are out for 6 hours, and about an evening that is over after that. Either guess can be wrong, and both lead on: if somebody is still out, "Add this evening" says so and offers to join them, and if everybody has ended, "Join" starts nothing and asks which of your sessions it was. If one of yours is running at that point, "Join" links that one.

### 4.5 End, delete, private

- **You end yours, others go on.** Nothing happens to theirs. They see that you've gone, and rounds skip you.
- **You delete yours.** It leaves the link with it.
- **You make yours private.** Your part disappears from the joint entry for everybody else. The people who were there still know you were in it; that's what leaving is for.
- **You close your account.** You leave every link, and invites you sent are withdrawn.

## 5. Rounds

### 5.1 Logging one

The Round button sits to the left of Add as soon as two people in the link have a session running. One tap logs the drink on the wheel for everybody there, you included. A round needs no connection to be logged, and is delivered when there is one.

The drink lands in somebody's session if

- they're in the link,
- their session is running, or was at the time of the round,
- neither of you has blocked the other.

Anybody else is left out, and the round on your screen says who got it. **Your own drink is logged whatever happens to the link**: if you left before the phone was online again, you still had that beer.

The round names the link it was logged in. So a round logged offline goes to the people it was for, even if you've joined somebody else since.

There are limits, because anybody with the code can get in and nobody can throw them out: at most 10 of a drink at a time, and 50 drinks from one person in somebody else's session.

### 5.2 On the other side

The drink shows up in your live session, with "from Kuba" on it, and a note over the totals says so and offers "Not mine". That removes it from your session. Nobody else is told.

Whoever logged the round can take it back for everybody from its row, or right away with Undo. A drink that its owner has edited stays.

A drink from somebody else counts as activity, so a session isn't closed on a person who only gets poured for. It doesn't change the size and strength your next drink starts with.

### 5.3 Why there's no table and no claiming

In a shared session "Give to the table" keeps a drink that nobody has claimed yet, because the session has a total and the drink belongs in it. Here there's no common total and no common list. A drink on the table would count for nobody, and claiming it takes more taps than logging it: open the list, pick, confirm, against one tap on Add. Somebody who arrives late logs what they had.

If Petr misses it, it can come back as a short list on the link, and the claim screen already exists.

## 6. The feed

### 6.1 What becomes a joint entry

Parts that belong to one link and that you can see are shown as one entry. Your own is one of them.

- With one part to see, it's that person's ordinary card. Nothing says that somebody else was there.
- **Your own running session stays out of the feed**, as always. It joins the entry when it ends.
- **Order**: the entry stands where its latest started part would. Older parts that load later join it without moving it.
- **Inside**, yours comes first, then the order in which they started. Never by units.
- Units, colours and palettes are each owner's own, as on every card.

### 6.2 The look

See §8.

### 6.3 The contract

`GET /v1/feed?joined=1`. Without the parameter the answer is what it was.

- `FeedItem.joined_id?: string`, next to `owner_uid`. It's there only when you'd see at least two parts, your own included.
- When a part of a link is on a page, its other visible parts come with it, even if they started earlier, up to a limit per page. The app therefore works out how far a page reaches from the latest part of each entry (§4.2 of the feed spec, "the floor rule").
- Only Home asks for it. The feed of a crew stays as it is.
- An entry counts once as new from friends, by its latest started part.

## 7. The page behind it

Route `joined/:joinedId`. It opens from the joint entry, from "With Kuba and Jana" on your own session's page, and from the people list.

It's the feed's card opened up: everybody's photos, then a row each in the order of the card, with the name of their session and what they wrote. Tapping a row opens that session's own page, where everything works as it does today. If you were in it, the people whose entry you can't see are listed under the rows with their name and whether they're still out, and there's "Leave". §8.2 has the look.

`GET /v1/joined-sessions/:joinedId/entries` returns the parts you can see, by the same rules as the feed. With fewer than two, and if you weren't in it, it answers 404.

### 7.1 Keeping it current

The live screen has the others' numbers from the same place. It reads them when it comes into view, when the app comes back to the front, when the device is back online, and when somebody joins. In between nothing is asked for: whenever a part changes in a way others can see, everybody else in the link is sent a push.

- A push carries the whole session as its receiver may see it, without the photos, and `null` for what isn't there any more. So a device that missed something never holds half a session.
- For a session its receiver can't see any more, the owner's name comes in its place. What's logged in it after that is told to nobody else.
- Numbers count as current only from a read on, and until the device goes offline or the app to the background, since pushes may be missed there. Otherwise they're the last known ones: muted at once, and with the time they're from (`as_of`) when offline, or when a read failed or takes longer than two seconds. A quick read after unlocking the phone therefore doesn't flash the words.
- A push to a device that isn't current has everything read again. It says nothing about the others, so it doesn't make their numbers newer.
- On the page, a running session that nobody has confirmed, because only the feed's copy is here, is muted and without "Live". There's no time to give for it. The live screen shows no number for somebody until the first read is in.
- Somebody who wasn't in it gets no pushes. The page reads for them whenever they open it or come back to it, and what they read isn't current any more once they look away, like a running session's card in the feed.
- A session of more than about 90 drinks is too large for a push, and changes at the next read.
- A push that comes before the first read brings one person's part alone. The page then still takes the rest from the feed.

## 8. Look

Three finished looks of the card in the feed were built from the app's own parts, and Petr picked the first, for everywhere these sessions show. Sizes are points on a 375 wide screen; type and colours are the feed's ([`session-feed.md`](./session-feed.md) §8).

- **A. A row each** (picked). One card, one row per person, every row ending in that person's own strip. It's what was asked for, "a joint list", and the only one that shows everybody without a tap.
- **B. A page each.** Today's card with everybody's faces on top, and a swipe to the next person. Only one entry is on screen, and the swipe competes with the one through photos.
- **C. One in front.** Yours, or the first to start, as today's card, and the others as small rows under it. Among friends it puts somebody in front for no reason.

### 8.1 The card (A)

`cardBG`, radius 12, everything clipped to it. From the top:

1. **Who and when**, 44 high, with 10 above and 12 to the left, like every card. Instead of one avatar up to three, 32 across, each over the one before by 10, inside a 2 pt `cardBG` ring. After 12 the names on one line, "You, Kuba and Jana"; from the fourth person on "You, Kuba and 3 others", counting only people you can see. When they don't fit, fewer are named and the rest counted; a screen reader still gets all of them. Below them the session name and day of the first row. "..." is there when you're one of them: your own session's menu, plus "Leave".
2. **Photos**, everybody's in one row to swipe through, oldest first, sized as on every card. Whose it is stands at the bottom left: face 20, name in white 13/18 bold, on `photoScrim` at 72%, 24 high, radius 12, 12 from both edges. The count stays as it is, and the dots get a dark ground like it, because this card has no shade over the photo. A tap on a photo opens the viewer with that person's photos.
3. **A row per person**, inset 12, at least 48 high (many kinds of drink wrap), with 10 above:
   - avatar 32, then 12
   - the name (15/20 bold, "You" for you) with "Live" or "Only you" beside it, and under it the duration (13/18, `textSupporting`)
   - on the right the units (24/28 bold, figures of equal width) with "units" beside them, and under them the drinks by type, as on every card
4. **The strip** under each row, 8 below it, edge to edge, in that person's colours and on the same scale as everywhere. It's what separates the rows, so there are no lines. The last one is the card's bottom edge and follows its corners.

At most four rows. With more, three and then "4 more" (13/18 bold, 44 high), which opens the page.

A tap on a row opens that person's session. A tap anywhere else opens the joint page. To a screen reader each row is a button that says everything on it, as a card does, and the top row is one that says who and when.

Captions aren't on the card: with several people it isn't clear whose words they are. They're one tap away, on the page.

### 8.2 The page

The standard header with the back button, titled with the day. Under it one card, the feed's own opened up:

1. **Photos**, everybody's in one row, as in §8.1.
2. **A row per person**, as in §8.1, yours first, with nobody left out. The name of the session stands under the person's name if they gave it one, and their caption between the row and its strip. "..." on the right opens that entry's menu; your own running session has none here. A tap opens that person's session.
3. **"Also there"**, for people whose entry you can't see, if you were in it: a face, a name, and "Live" or "Ended". No number, and nothing that says why.

Under the card, while somebody else is in it, "Leave" as a plain button. Leaving asks once.

Two others were built. A summary with everybody's feed card under it shows everybody twice. One card with each person's photos in their own part keeps a photo beside its owner, but eight people make it long and the numbers end up far apart. In the one picked, all the numbers come before any long scrolling.

### 8.3 During a session

Your own number and the others' are one card at the top of the Add tab, in place of the block with your number alone:

1. **Your number**, as large as without anybody else, with "units" and your drinks by type beside it, and your strip under it.
2. **Others, a row each**, 44 high: face 24, first name (with as much of the surname as it takes where two people share one), "Live" or "Ended", their drinks by type (three kinds at most, fewer when the name needs the room), their number at 20/24, and their strip as the row's edge. People still out come first, then those who have ended, never by units.
3. **The rest in one line**, faces with a number each, a dot on whoever is still out, and "+3" for those who don't fit. Somebody whose session you can't see is a face without a number.

The others' part is one button and opens the page. Nothing there needs a tap to be read, and your own number is no button and is read out as without them.

**The wheel comes first.** At least about four of its rows (3.75, or 218 points) stay in sight, and the others get the lines that leaves, one at the least and three at the most. When there are more people than lines, the last line is the faces, so the rows go first. By the height of the screen without the notch and the home bar:

| Height                      | Lines | With one other | With two | With three or more   |
| --------------------------- | ----- | -------------- | -------- | -------------------- |
| 754 and up (iPhone 15)      | 3     | their row      | two rows | two rows, then faces |
| 710 to 753 (iPhone 13 mini) | 2     | their row      | two rows | one row, then faces  |
| under 710 (iPhone SE)       | 1     | their row      | faces    | faces                |

Below about 666 there aren't four rows even on your own. One line takes nothing from the wheel there, because the last drink's box gives up a row for it (below): with it the wheel is as high as without anybody else, two rows on 320 x 568. Opening the serving bar or losing the connection takes from the wheel as it does on your own.

The size of the card follows from the screen and the number of people alone, so nothing moves under your finger when somebody logs.

To make the room, the last drink's box is one row high while somebody else is in the link: the drink on the left, "All 5" on the right.

**When the numbers aren't current**, "as of 21:40" stands where "Live" does, and the numbers and strips are muted (§7.1). Your own number is always current and never muted.

The rest of the screen:

- The people button in the header is the shared session's, without the crown. Its list says who's still out and who has ended, offers "Add friend" to people you aren't friends with, "Invite", "See everybody's entries" and "Leave".
- A drink somebody else logged says "from Kuba" where the time is.
- The note about it uses the app's bar with an action, the one that offers Undo: "Kuba logged a beer for you", "Not mine". Several at once make one note. It lies over the others' rows, never over your number.

Two others were built. One line a person with all strips on one scale takes less room, but it reads as a race, and it has no drinks by type. One line of faces that opens into rows leaves the wheel the most room and costs a tap to see who had what; short screens get its closed line.

## 9. If only one stays

- **Only joined sessions**: turn the flag on, let shared sessions that are running end, then remove the shared documents' ops and screens. Past shared sessions stay readable: everybody already has a copy with their own drinks. The code pool, invites and Round stay.
- **Only shared sessions**: remove `JOINED_SESSIONS` and what's listed as separate in §3.4. Linked sessions are ordinary sessions, so nothing has to be converted; `joined_id` can stay on them unread.
- **Both**: the choice in J13 needs better words than a comparison does, and somebody in a shared session still can't join a link.

## 10. Before it's switched on

1. The API is on the environment.
2. Enough people have an app version that knows the flag. An invite to somebody on an older version sends a push that leads nowhere for them.
3. `SESSION_OPS` and `SESSIONS_V2_SCHEMA` stay on. A session stored the old way can't be linked, and isn't offered.

## 11. Later

- A push when a round lands while the app is closed, and the lock screen counting it (shared sessions don't have that either).
- Joining from a friend's live card.
- "I was there too" on a friend's entry, which asks to be let in.
- Nearby friends and crews offering a joined session instead of a shared one.
- Reactions: they belong to a person's session, so a joint entry shows each part's own.
