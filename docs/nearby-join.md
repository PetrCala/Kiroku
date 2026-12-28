# Nearby friends

Two friends each have a live session running and turn out to be in the same part of town. Kiroku tells both of them, and either one can start a shared session with the other.

It's off until you turn it on, it only ever works between friends who both chose each other, and nobody sees where anybody is.

The flag is `NEARBY_FRIENDS`, off in every build. It needs shared sessions (`docs/sessions-v2.md`, §7).

---

## 1. Decisions

| #   | Decision              | Choice                                                                                                                                                                                                                                  |
| --- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | How "near" is found   | **The phone's location, rounded on the phone, compared on the server.** Reasons in §2.                                                                                                                                                  |
| L2  | What leaves the phone | **The number of a map square about 800 m wide.** Never a coordinate, an accuracy, a speed or a place name.                                                                                                                              |
| L3  | What counts as near   | **The same square or one touching it.** Always true within about 800 m, never true beyond about 2.3 km in Prague.                                                                                                                       |
| L4  | Who takes part        | **Only friends you picked, who also picked you.** Off by default. A new friend is never added by itself.                                                                                                                                |
| L5  | When it runs          | **While your live session runs and Kiroku is open on screen, on the one device where you turned it on.** No background location. A private session takes no part, nor does one with no drink in the last 3 hours.                       |
| L6  | How long it's kept    | **One square per person, replaced each time, matched with nobody after 30 minutes, deleted when the session ends.** No history, not in backups, not in logs.                                                                            |
| L7  | Who is told           | **Both, at the same moment, once until both sessions are over.** Nobody can learn that you're near without you being told the same about them, and they can't take that notice back.                                                    |
| L8  | What it says          | **"Kuba might be nearby"** in the app, and **"A friend might be nearby"** in the push, which names nobody. No distance, direction, place or time. "Might", because a square can be 30 minutes old and 2 km off.                         |
| L9  | Accepting             | **An ordinary invite to a shared session.** Both people say yes before anybody sees a drink. No new way into a session.                                                                                                                 |
| L10 | Turning it off        | **One tap on Home, and it stops at once, offline too.** Nobody is told, and nothing they see changes because of it. The live session screen has no such line, because logging comes first; its invite screen has a row to the settings. |
| L11 | No record             | **It isn't written to the notification list's history.** "Kuba was near you at 21:40" is location history. It shows under "Waiting for you" for its hour, then it's gone.                                                               |
| L12 | Not a nudge to drink  | **Only somebody whose own session is already running hears anything.** This is where it stays inside N8 of `docs/notifications.md`: there is no "your friend started drinking", and the words don't mention drinking.                   |

Everything in this table is a proposal until Petr confirms it (§9). His starting points were: opt-in on both sides, foreground only, coarse, only during a live session, matched on the server between friends only, never stored after the session. Each row keeps to those or is stricter.

---

## 2. Why this way

### 2.1 What others learned

- **Exact distance gives people away.** Researchers located users of six dating apps from the distances and filters the apps showed ([USENIX Security 2024](https://www.usenix.org/system/files/usenixsecurity24-dhondt.pdf)). Rounding the position to a grid before comparing held up. So there's no distance here, and the rounding happens on the phone.
- **On by default is the mistake people remember.** Strava turned Flyby off for everyone in 2020 after women found that strangers on the same route could see them ([DC Rainmaker](https://dcrainmaker.com/2020/10/strava-flyby-feature.html)).
- **A log of places is a liability even when each entry is harmless.** Bellingcat traced military staff through Untappd check-ins ([2020](https://www.bellingcat.com/news/2020/05/18/military-and-intelligence-personnel-can-be-tracked-with-the-untappd-beer-app/)). So nothing here outlives the session, and there's no venue.
- **Being asked to share is its own pressure.** Work on partner abuse keeps finding location sharing that wasn't freely chosen ([eSafety Australia](https://esafety.gov.au/research/attitudes-that-normalise-tech-based-coercive-control), [NNEDV](https://www.techsafety.org/for-technologists)). So switching off is silent, and Kiroku never says that a friend hasn't turned it on.

### 2.2 Ways to tell that two phones are close

| Way                    | Verdict                                                                                                                                                                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Location, rounded**  | **Picked.** Works on iOS, Android and web with what the app already ships. The two phones don't have to be awake at the same moment. Weak in basements, and it can be faked (§5).                                                             |
| Bluetooth              | The best proof of being in one room, and no location at all. But both apps have to be on screen in the same few seconds, because it runs in the foreground only, and people open Kiroku for seconds at a time. Needs new native code; no web. |
| Same Wi-Fi             | iOS and Android both ask for precise location to read the network's name. Misses everybody on mobile data.                                                                                                                                    |
| Same internet address  | No permission needed, which is what's wrong with it: it would infer location without asking. Mobile carriers also put thousands of people behind one address.                                                                                 |
| Ultrasound             | Google shut its version down in 2023. A microphone prompt in a drinking diary.                                                                                                                                                                |
| Checking in to a venue | The most honest, and it needs venues, which Sessions v2 decided against. It also asks for typing in the middle of a night out.                                                                                                                |
| QR code or join code   | Exists. The answer for people at the same table; this feature is for the ones who don't know yet that a friend is around the corner.                                                                                                          |

### 2.3 Why the phone needs precise location to send something coarse

The system's own "approximate" setting is too rough to say "nearby" honestly. On Android it's about 3 km²; on iOS it's an area of kilometres that moves a few times an hour. Two people at one table could look 3 km apart. So the phone reads a normal fix (about 100 m, not GPS-grade), rounds it to a square and forgets it.

Someone who granted only approximate location gets no matches, and the settings screen says why. A fix worse than 500 m isn't sent.

### 2.4 Why 800 m and 30 minutes

**800 m.** The point is the friend two streets away, not the one across the table. About ten minutes' walk is "nearby" in that sense. A smaller square would say more about where someone is, and miss more people.

**30 minutes.** With the app read only while it's open, a square arrives when somebody opens Kiroku to log something, and nobody does that every few minutes. Ten minutes would miss most friends. An hour would find a few more and keep everybody's square for twice as long. Over an evening either person opening the app is enough, so 30 minutes finds nearly as many.

Both are single constants, to be tuned on two real phones before the flag goes on.

### 2.5 Why one device

Settings belong to an account, and an account can be signed in on a second phone or a partner's tablet. If the switch followed the account, whoever held that tablet could turn it on for the phone in your pocket, add themselves to your friends list, and read your notices.

So turning it on ties it to the device in your hand. Only that device sends squares, picks friends, shows cards and gets the push. Turning it on somewhere else moves it there, and the first device shows it as off.

---

## 3. How it behaves

### 3.1 Turning it on

Settings > Privacy > **Nearby friends**, and a row leading there on the live session's invite screen.

The screen has, top to bottom:

1. What it does, in two sentences.
2. The main switch, and beside it what flipping it agrees to: the phone sends Kiroku a square about 800 m wide, never the exact spot; it's deleted when the session ends; it works on one device at a time. This is part of the switch, so it's on the first screen of the smallest phone too.
3. **Friends**: one switch each, all off at first, with "Turn on for all" above them. That sets the friends you have today; one you add later starts off.
4. **How it works**: only while a session runs and Kiroku is open; both have to pick each other; the square goes to Kiroku's server and can match for 30 minutes; it's deleted when your session ends, or after 3 hours without a new one; friends never see where you are, and aren't told when you turn this off.

On any other device signed in to the same account the switch is off, with one more line saying that another device has it on.

Flipping the switch is what asks for the system's location permission, after the text above has been read. No permission, no switch. Precise location turned off, or the permission taken away later, shows as one line under the switch with a button to the system's settings. So does a phone that finds no position at all, for example in a basement, without the button, because no setting helps there.

Some browsers don't say after a reload whether location is allowed. Then nothing is sent, nothing is deleted, and the same line has an **Allow location** button that asks again.

Location per drink is a separate setting. Neither one turns on the other.

### 3.2 While a session runs

- The app sends its square when the session starts, when the app comes to the front, and every 5 minutes while it stays on screen. One that didn't get through is tried again after a minute, up to three times. A restart may send at once, because the phone doesn't write down when it last sent; the limits on the server (§5.2) hold either way.
- A session the server refused to start sends no square and shows no line. It goes on running on the phone with its drinks, and the app has said that it couldn't be started, but the server doesn't have it, so nobody could match. The phone keeps a note of which session that is, so this holds after a restart too.
- Home shows one slim line under the live card: "Nearby friends is on · 4 friends", with **Turn off**. One tap, no question. It's a control and a reminder in one, so nobody has this on without knowing, and an added friend shows in the count. The line is there only when squares are really being sent: permission given, a position found, somebody picked, session not private. If the phone stops finding a good enough position, the line stays for the 30 minutes that the last square can still match, and then goes. A restart forgets when that was, so after one the line goes at the first reading without a position.
- A session with no drink for 3 hours stops taking part until the next one. A session somebody forgot to end shouldn't match over breakfast. A drink entered more than 30 minutes after its own time doesn't count as the last one. The server says when it was entered, so a drink from a phone that had no connection for that long doesn't count either. The session starts taking part again with the next drink.
- Nothing is added to the drink-logging screen. Logging comes first.
- Nothing is queued offline. A square that couldn't be sent is dropped, because a late one would be wrong. Turning off is the exception: the phone stops at once and tells the server when it can, even if that's after signing out and in again.

### 3.3 A match

Both people get it at the same moment:

- **App open:** a card on Home, in the place and the look of the session invite card, and the in-app banner over any other screen.
- **App closed:** a push, which has its own switch in Settings > Notifications. It names nobody, because a lock screen is read by whoever is beside you. Tapping it opens Home, where the card is.

> **A friend might be nearby**
> You both have a session running. Open Kiroku to see who.

The card has a round "Not now" and **Join**. Join opens a screen that says what a shared session means (you'll see each other's drinks) with the real buttons at the bottom:

| Situation                                                  | Main button     | What happens                                                                                                                           |
| ---------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Neither is in a shared session, or you are and may invite  | **Invite Kuba** | An ordinary friend invite to your session. Kuba gets the usual invite and the usual join screen, with "move my drinks" or "keep them". |
| Kuba is in a shared session, and you aren't                | **Ask to join** | Kuba's card changes to "Tomas would like to join". **Let Tomas in** sends the ordinary invite.                                         |
| Each is in a different shared session                      | none            | No match is made. Neither could join without leaving people behind.                                                                    |
| One is in a shared session but may not invite people to it | none            | No match is made. There would be nothing to press.                                                                                     |
| Both are already in the same one                           | none            | No match is made.                                                                                                                      |

Under the main button: **Not now**, and a quieter **Stop matching with Kuba**, which turns that friend off. Once the friend's session is over there's nothing to answer, so the button that puts the card away says **Dismiss**.

- A card goes away after an hour, when you answer it, when you switch that friend off, unfriend or block them, or when your own session ends.
- An invite from that friend takes the card's place while it's waiting. Join or decline it and the card is done too. If they take the invite back, the card returns for the rest of its hour.
- It doesn't go away because of anything the other person does. If they end their session, the card stays for its hour and says that the session is over, and no longer that they'd like to join if they had asked. Otherwise somebody could look for you, find you, end their session and leave you none the wiser. Closing an account is the one exception: it deletes that person's data everywhere, their side of a match included.
- "Not now" isn't sent to anybody. Neither is not answering.
- One pair is told once. They hear about each other again only when both have ended the sessions they had.
- Every match sends its push, and a newer one replaces the older on the phone. Within 30 minutes of the last it comes without a sound on iOS, so a party isn't ten alarms. Android ties the sound to a notification channel, so there it rings each time for now.
- A push that can't be delivered within the hour isn't delivered at all.

### 3.4 Per friend

- The switch in Nearby friends, and the same switch in the menu on a friend's profile.
- Unfriending or blocking turns it off for both, and it stays off if you become friends again. Your own card goes at once. Theirs runs out its hour and says that the session is over, even if the two of you become friends again meanwhile.
- "Hide my data" from a friend, or from everybody, stops matches with them too.
- A friend who is switched off isn't told. If a card is already on their phone it runs out at its normal time, and asking to join from it looks like it wasn't answered.

---

## 4. Contract

### 4.1 The square

A standard web map tile at zoom 15, computed on the phone:

```
n = 2^15
x = floor((lng + 180) / 360 * n)
y = floor((1 - ln(tan(lat) + 1 / cos(lat)) / π) / 2 * n)      lat in radians, clamped to ±85.05
```

It's about 800 m wide in Prague (1.2 km at the equator, 600 m in Oslo). Two squares touch when `|x1 - x2| ≤ 1` (wrapping at `n`) and `|y1 - y2| ≤ 1`.

### 4.2 Settings

In `user_preferences/<uid>`, so app open already delivers them to their owner under the `preferences` key. They're never part of what friends can read.

```ts
type Preferences = {
  // ...
  /** Absent means off */
  nearby_enabled?: boolean;
  /** The friends picked, by user id. Absent means none. */
  nearby_friends?: Record<UserID, true>;
  /** Push switch. Absent means on, like the others. */
  push_friend_nearby_enabled?: boolean;
  /** The one device it's on for, as the SHA-256 of its id (hex). Set with `nearby_enabled: true`. */
  nearby_device?: string;
};
```

Every nearby request carries `deviceId`, the id the app already registers its pushes with. So the push can go to the tied device alone. Preferences reach every device on the account, so they carry only its hash: with the id itself, another device could pose as the phone.

`POST /v1/nearby/settings` with `{deviceId, enabled?: boolean, friends?: Record<UserID, boolean>}`. Answers with a `preferences` merge. Ids that aren't friends are skipped. `enabled: false` also deletes the caller's square, but only from the tied device: from another one it changes nothing and answers with what is stored, so an old phone that comes back online can't switch off the new one. Switching a friend off, or everything off, removes the caller's own cards.

- `enabled: true` ties it to `deviceId`, taking it from any other device and deleting the square that one left.
- Turning things off works from any device. Turning a friend on works only from the tied one; anywhere else it's 403 `other_device`.

### 4.3 Sending a square

`POST /v1/nearby/ping` with `{deviceId, sessionId, cell: {z: 15, x, y}}`. The answer always sets the caller's whole `nearbyMatches` (§4.4), so every ping also repairs a client that missed something.

Refused with 403 `nearby_off` when the caller hasn't turned it on or sends from another device, 409 `session_not_live` when the session isn't theirs, isn't running or is private, and 403 `nearby_unavailable` when the server's kill switch is set (`config/feature_flags/NEARBY_FRIENDS` is `false`). A refused ping also deletes the square stored before it, unless it came from another device. After any of these the app drops the cards it has and doesn't try again after a minute. If there's still a reason to send one, the next square goes out after the usual 5 minutes, or when the app next comes to the front. Everything else that stops a match answers exactly like "nobody is near".

The server then:

1. Applies the limits in §5.2 and stores the square, replacing the last one.
2. Reads the squares of the friends the caller picked. Only those, by id: there is no way to look people up by place.
3. For each one that touches and is at most 30 minutes old, checks: friends both ways, picked both ways, turned on both ways, no block, no ban, no "hide my data" either way, both sessions live and not private, somebody able to invite (§3.3), not told about each other already.
4. Creates the match in a transaction, so two pings at once make one match and one notice. Neither side can read it until every check has been made again and it's confirmed for both at once. Otherwise somebody could see the card, switch the other person off, and leave them untold.
5. Tells the other person: a live update, then a push. The caller has the answer already.

### 4.4 Matches in the app

Onyx key `nearbyMatches`, one entry per friend:

```ts
type NearbyMatches = Record<
  UserID,
  {
    /** When it was found, and when the card goes (ms) */
    at: number;
    expires_at: number;
    /** What the main button does */
    action: 'invite' | 'ask';
    /** They asked to join your session */
    asked_by_friend?: true;
    /** You asked to join theirs. Set whether or not the ask reached them. */
    asked_by_me?: true;
    /** Their session is over, so there's nothing left to join */
    ended?: true;
  }
>;
```

- The app keeps this in memory only. It's dropped at launch, at sign-out and when the session ends, and read again.
- `GET /v1/nearby/matches?deviceId=` answers with a `set` of the whole key, empty for any other device. The app reads it when it comes to the front during a live session with this turned on.
- `POST /v1/nearby/dismiss` with `{friendId}`: takes the caller's card away and nothing else.
- `POST /v1/nearby/ask` with `{friendId}`: for `action: "ask"`. Marks the match and notifies the friend, once. The answer is the same, and takes the same 2 seconds, whether or not the friend can still be asked.
- `POST /v1/nearby/clear`: deletes the caller's square and their own cards, when it comes from the tied device. Sent on sign-out and when the system permission is gone. A ping that reaches the server within 30 seconds after it is ignored, because it may have left the phone before.
- None of these go through the app's stored request queue, except turning things off.
- Inviting uses the existing invite route. Nothing in `nearbyMatches` is needed to send it, and it gives no right to anything.

### 4.5 What the server stores

Everything under one root, closed to clients in the database rules:

```
nearby/pings/<uid>            {z, x, y, at, session_id}
nearby/matches/<pair>         {at, expires_at, users, sessions, per-person state}
nearby/user_matches/<uid>     which pairs a person is in
nearby/quota/<uid>            counts and times of moves, the last push    no location in it
```

- **The square is deleted when the session ends**, whichever way it ends: ended, discarded, replaced by a new one, left, removed from, closed by the host, closed automatically, deleted account. A job every 15 minutes removes anything a crash left behind, and any square not renewed for 3 hours. Between 30 minutes and 3 hours it matches nobody; it's there to tell whether you've moved, or opening Kiroku once an hour in one place would use up the limits in §5.2.
- **A match** holds no square. After its hour, or once one of the two sessions is over and the other person's card has run out, all that's left of it is a mark that these two have been told, with no time and no place. The mark goes when both sessions are over.
- **The quota outlives the session on purpose**, or ending and starting again would reset it. It holds counts, not places, and goes after 12 hours.
- **Not in the daily backup.** The backup copies the whole database, so `nearby` is taken out of the copy before it's packed and uploaded.
- **Not in the update log.** Live updates are normally stored so a phone can catch up later. These are sent without being stored; the app asks for the current list instead.
- **Not in the notification list's records** (L11).
- **Not in logs.** The server doesn't log request bodies. The app logs what it sends in two places (the API layer and the logging middleware), so the nearby requests are excluded from both by name, as the realtime sign-in already is.
- **Not left at Apple's or Google's push service.** The push expires with the card, and says neither who nor where.

---

## 5. Threat model

Who could misuse this, and what stops them. The first group is the one that matters most: people you know.

### 5.1 Threats and answers

| Threat                                        | Answer                                                                                                                                                                                                                                                 | What's left                                                                                                                                                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Stalking by a friend or an ex**             | Off by default, friend by friend, both ways. Never automatic for new friends. No map, no distance, no history. Only while your own session runs. Whoever learns that you're near is shown to you, and can't take it back.                              | A friend you picked can learn that you're out and roughly which part of town, once a night. Night after night, that adds up to a pattern. The answer is the friend's switch.                                                                                 |
| **A friend you no longer want near you**      | Their switch, "Stop matching" on the card, "Hide my data", unfriend and block all end it at once and silently.                                                                                                                                         | They may already have a card. It runs out within the hour, and unfriending or blocking leaves nothing on it to press.                                                                                                                                        |
| **A partner with your account or your phone** | It's tied to one device (§2.5), so a second device on your account can't turn it on for your phone, add a friend to it or read the notices. Home says that it's on, and for how many friends, during every session. The push names nobody.             | Somebody holding your unlocked phone can turn it on there. The line on Home is what gives it away. They can also already read your diary. In a browser, the history shows that a match was opened and when, with the friend's id in the address and no name. |
| **Pressure to turn it on**                    | Kiroku never shows whether a friend has it on, never suggests asking them, and never says why there's no match.                                                                                                                                        | Pressure outside the app.                                                                                                                                                                                                                                    |
| **Reading a place out of the notice**         | It says "might be nearby" and nothing else. Same words at 50 m and at 2 km. Once until both sessions are over, so no string of notices to follow. The card ends on its own clock, not when you leave.                                                  | "Near me, in the last half hour" is what the feature is. A friend at home learns you're in their part of town.                                                                                                                                               |
| **Faking a location to search for someone**   | A budget of moves and jumps (§5.2), one notice until both sessions are over, and the person searched for is always notified. A fix that Android marks as fake isn't sent; the budget is the real protection, because that check is easy to get around. | A picked friend with a changed app can try up to about 45 km² in a night, and a hit after a careful approach narrows you down to a strip of about 800 m by 2.5 km. It costs them a notice with their name on your phone.                                     |
| **Learning who switched them off**            | Every reason for "no match" gives the same answer. An ask to someone who switched off looks unanswered.                                                                                                                                                | Somebody who knows from elsewhere that you're close, and that you both used this last week, can guess.                                                                                                                                                       |
| **Getting into a session uninvited**          | A match gives no access. The way in is the existing invite with its own checks.                                                                                                                                                                        | None beyond invites today.                                                                                                                                                                                                                                   |
| **Our own database or a backup leaking**      | One square per person with a running session, never one older than 3 hours. No coordinates, no history, nothing in backups or logs.                                                                                                                    | Whoever reads the live database sees squares about 800 m wide for people out right now, and which friends are near each other.                                                                                                                               |
| **Reading it as "go and drink"**              | Only people already in a session. Plain words. No streaks, counts or repeated notices.                                                                                                                                                                 | A reviewer at a store may still ask. The answer is in §7.                                                                                                                                                                                                    |

### 5.2 Limits, all on the server

| What                                                                      | Limit                                                                   |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| A different square, or a new session's first one                          | once in 10 minutes. An earlier move is ignored and the old square stays |
| All moves, a session's first square included                              | 12 in 12 hours                                                          |
| Jumps: a move further than a touching square, or a session's first square | 6 of those 12                                                           |
| Notices per pair                                                          | one until both sessions are over                                        |
| Requests                                                                  | 20 a minute for each person, across the nearby routes                   |

The 12 hours are a fixed window, so somebody who times it around the edge gets the double, once.

Past the 12 or the 6, the stored square is deleted and no new one is taken until the window passes. The count belongs to the person, not to the session.

Somebody sitting on the edge of two squares mustn't burn through this by flipping between them. The phone sees to that: it stays with the square it last sent until it's clearly (150 m) outside it.

Running into a limit answers like "nobody is near". The cost is honest use at the extremes: a tram across the city with Kiroku open the whole way can use up the evening.

---

## 6. Look

Everything uses what's there: `SessionInvitesCard` for the card, the join screens' layout for the screen, `PrivacyScreen` for the settings.

- **Card:** same row, photo, height, round decline and small yellow button as a session invite. Several matches fold up the same way. If there's an invite as well, the invite is on top.
- **Screen:** the photo, the title, one short paragraph, and the buttons fixed at the bottom, stacked.
- **Slim line on Home:** one line of small supporting text with a location mark at its left and "Turn off" at its right. No card behind it.

The strings are in `src/languages`. Wording goes through the glossary and copy rules in `contributingGuides/COPY_VOICE.md`. Czech avoids verbs and cases that need a person's gender or an inflected name where it can.

---

## 7. Stores and privacy texts

No new dependency and no new permission: `expo-location`, both Android location permissions and the iOS permission are in the app for location per drink. The iOS permission text and `PrivacyInfo.xcprivacy` (Coarse Location beside Precise) already cover both uses. Still to do, by hand:

| Where                       | Change                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App Store privacy label     | Add Coarse Location with the same answers. By hand, before the flag goes on in a store build.                                                          |
| Play, Data safety           | Approximate location: collected, optional, app functionality, not "processed ephemerally" (it's kept until the session ends, or for 3 hours). By hand. |
| Play, content rating        | "Shares precise location with other users" stays **No**: friends get "might be nearby", never a location.                                              |
| Play, precise location form | Google wants every app that asks for precise location to declare it by 27 January 2027. Kiroku already does, with or without this feature.             |
| kiroku.cz/privacy           | Needs a paragraph: what is sent, to whom it's shown, for how long. Before the flag goes on.                                                            |
| Review notes, both stores   | How to see it with two accounts; that it's off by default, deleted with the session, and reaches only people whose session is already running.         |

**Android asks for both precise and approximate together.** Android 12 can ignore a request for precise alone, so the shared permission helper asks for both, for location per drink too.

---

## 8. Turning it on

1. `SHARED_SESSIONS` is on for the same people. Without it this flag does nothing.
2. Two phones, one evening: the square size, the 30 minutes, and what basements do.
3. The store forms and the privacy page (§7).
4. `NEARBY_FRIENDS` in the remote config. Setting it to `false` there stops the server too.

---

## 9. Decisions for Petr to confirm

1. **"Coarse" means what leaves the phone, not the system's approximate setting** (§2.3). The other way is honest only as "somewhere in the same city".
2. **About 800 m, and 30 minutes** (§2.4).
3. **You have to have a session running yourself to hear about a friend.** Somebody who isn't drinking is never told.
4. **Friends are picked one by one, and new ones start off** (L4). Fewer people will use it than with "all friends", and that's the price of it being safe with friends made by joining a stranger's session.
5. **"Might be nearby", without "drinking"** (L8, L12), instead of "is drinking near you".
6. **Accepting is an invite, so both say yes** (L9).
7. **It leaves no trace in the notification list** (L11).
8. **The line on Home during every session, and none on the session screen** (§3.2, L10).
9. **One device per account** (§2.5).
10. **A notice stays for its hour even if the other person's session ends** (§3.3). It holds a name and no place. The alternative hides a search from the person searched for.
11. **The push names nobody** (L8). Friendlier would be "Kuba might be nearby" on the lock screen.
12. **No square for a session the server refused to start** (§3.2). Nearby friends stays off for the rest of that session, even if everything else works again.

## 10. Later

- **Bluetooth as a second signal** for "at the same table", if people want it for that.
- **Off for one evening**, coming back by itself. Turning off keeps the friends picked, but it stays off.
- **A reminder now and then** of who can match with you.
- **A second notice when a friend comes much closer.** Today a pair told at 2 km isn't told again at the next table.
- **Offering the shared session's name** in the card, once there's a reason to choose between several.
