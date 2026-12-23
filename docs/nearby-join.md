# Nearby friends

Two friends each have a live session running and turn out to be in the same part of town. Kiroku tells both of them, and either one can start a shared session with the other.

It's off until you turn it on, it only ever works between friends who both chose each other, and nobody sees where anybody is.

The flag is `NEARBY_FRIENDS`, off in every build. It needs shared sessions (`docs/sessions-v2.md`, §7).

---

## 1. Decisions

| #   | Decision              | Choice                                                                                                                                                                                                    |
| --- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | How "near" is found   | **The phone's location, rounded on the phone, compared on the server.** Reasons in §2.                                                                                                                    |
| L2  | What leaves the phone | **The number of a map square about 800 m wide.** Never a coordinate, an accuracy, a speed or a place name.                                                                                                |
| L3  | What counts as near   | **The same square or one touching it.** Always true within about 800 m, never true beyond about 2 km.                                                                                                     |
| L4  | Who takes part        | **Only friends you picked, who also picked you.** Off by default. A new friend is never added by itself.                                                                                                  |
| L5  | When it runs          | **While your live session runs and Kiroku is open on screen.** No background location. A private session takes no part.                                                                                    |
| L6  | How long it's kept    | **One square per person, replaced each time, ignored after 30 minutes, deleted when the session ends.** No history, not in backups, not in logs.                                                          |
| L7  | Who is told           | **Both, at the same moment, once per pair of sessions.** Nobody can learn that you're near without you learning the same about them.                                                                      |
| L8  | What it says          | **"Kuba might be nearby".** No distance, direction, place or time. "Might", because a square can be 30 minutes old and 2 km off.                                                                          |
| L9  | Accepting             | **An ordinary invite to a shared session.** Both people say yes before anybody sees a drink. No new way into a session.                                                                                   |
| L10 | Turning it off        | **One tap, from Home and from the session, and it deletes your square at once.** Nobody is told, and nothing they see changes because of it.                                                              |
| L11 | No record             | **It isn't written to the notification list's history.** "Kuba was near you at 21:40" is location history. It shows under "Waiting for you" while it lasts, then it's gone.                               |
| L12 | Not a nudge to drink  | **Only somebody whose own session is already running hears anything.** This is where it stays inside N8 of `docs/notifications.md`: there is no "your friend started drinking", and the words don't mention drinking. |

Everything in this table is a proposal until Petr confirms it (§9). His starting points were: opt-in on both sides, foreground only, coarse, only during a live session, matched on the server between friends only, never stored after the session. Each row keeps to those or is stricter.

---

## 2. Why this way

### 2.1 What others learned

- **Exact distance gives people away.** Researchers located users of six dating apps from the distances and filters the apps showed ([USENIX Security 2024](https://www.usenix.org/system/files/usenixsecurity24-dhondt.pdf)). Rounding the position to a grid before comparing held up. So there's no distance here, and the rounding happens on the phone.
- **On by default is the mistake people remember.** Strava turned Flyby off for everyone in 2020 after women found that strangers on the same route could see them ([DC Rainmaker](https://dcrainmaker.com/2020/10/strava-flyby-feature.html)).
- **A log of places is a liability even when each entry is harmless.** Bellingcat traced military staff through Untappd check-ins ([2020](https://www.bellingcat.com/news/2020/05/18/military-and-intelligence-personnel-can-be-tracked-with-the-untappd-beer-app/)). So nothing here outlives the session, and there's no venue.
- **Being asked to share is its own pressure.** Work on partner abuse keeps finding location sharing that wasn't freely chosen ([eSafety Australia](https://esafety.gov.au/research/attitudes-that-normalise-tech-based-coercive-control), [NNEDV](https://www.techsafety.org/for-technologists)). So switching off is silent, and Kiroku never says that a friend hasn't turned it on.

### 2.2 Ways to tell that two phones are close

| Way                       | Verdict                                                                                                                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Location, rounded**     | **Picked.** Works on iOS, Android and web with what the app already ships. The two phones don't have to be awake at the same moment. Weak in basements, and it can be faked (§5).                                                               |
| Bluetooth                 | The best proof of being in one room, and no location at all. But both apps have to be on screen in the same few seconds, because it runs in the foreground only, and people open Kiroku for seconds at a time. Needs new native code; no web.    |
| Same Wi-Fi                | iOS and Android both ask for precise location to read the network's name. Misses everybody on mobile data.                                                                                                                                      |
| Same internet address     | No permission needed, which is what's wrong with it: it would infer location without asking. Mobile carriers also put thousands of people behind one address.                                                                                   |
| Ultrasound                | Google shut its version down in 2023. A microphone prompt in a drinking diary.                                                                                                                                                                  |
| Checking in to a venue    | The most honest, and it needs venues, which Sessions v2 decided against. It also asks for typing in the middle of a night out.                                                                                                                  |
| QR code or join code      | Exists. The answer for people at the same table; this feature is for the ones who don't know yet that a friend is around the corner.                                                                                                             |

### 2.3 Why the phone needs precise location to send something coarse

The system's own "approximate" setting is too rough to say "nearby" honestly. On Android it's about 3 km²; on iOS it's an area of kilometres that moves a few times an hour. Two people at one table could look 3 km apart. So the phone reads a normal fix (about 100 m, not GPS-grade), rounds it to a square and forgets it.

Someone who granted only approximate location gets no matches, and the settings screen says why. A fix worse than 500 m isn't sent.

### 2.4 Why 800 m and 30 minutes

**800 m.** The point is the friend two streets away, not the one across the table. About ten minutes' walk is "nearby" in that sense. A smaller square would say more about where someone is, and miss more people.

**30 minutes.** With the app read only while it's open, a square arrives when somebody opens Kiroku to log something, and nobody does that every few minutes. Ten minutes would miss most friends. An hour would find a few more and keep everybody's square for twice as long. Over an evening either person opening the app is enough, so 30 minutes finds nearly as many.

Both are single constants, to be tuned on two real phones before the flag goes on.

---

## 3. How it behaves

### 3.1 Turning it on

Settings > Privacy > **Nearby friends**, and a row leading there on the live session's invite screen.

The screen has, top to bottom:

1. What it does, in two sentences.
2. The main switch.
3. **Friends**: one switch each, all off at first, with "Turn on for all" above them. That sets the friends you have today; one you add later starts off.
4. **How it works**: only while a session runs and Kiroku is open; both have to pick each other; your phone sends a square about 800 m wide, never your exact spot; it's deleted when your session ends; friends never see where you are, and aren't told when you turn this off.

Flipping the switch is what asks for the system's location permission, after the text above has been read. No permission, no switch. Precise location turned off, or the permission taken away later, shows as one line under the switch with a button to the system's settings.

Location per drink is a separate setting. Neither one turns on the other.

### 3.2 While a session runs

- The app sends its square when the session starts, when the app comes to the front, and every 5 minutes while it stays on screen. Never more often than that.
- Home shows one slim line under the live card: "Nearby friends is on", with **Turn off**. One tap, no question. It's a control and a reminder in one, so nobody has this on without knowing.
- Nothing is added to the drink-logging screen. Logging comes first.
- Nothing is queued offline. A square that couldn't be sent is dropped, because a late one would be wrong.

### 3.3 A match

Both people get it at the same moment:

- **App open:** a card on Home, in the place and the look of the session invite card, and the in-app banner over any other screen.
- **App closed:** a push. It has its own switch in Settings > Notifications.

> **Kuba might be nearby**
> You both have a session running. Start a shared one?

The card has a round "Not now" and **Join**. Join opens a screen that says what a shared session means (you'll see each other's drinks) with the real buttons at the bottom:

| Situation                                                | Main button       | What happens                                                                                                                      |
| -------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Neither is in a shared session, or you are and may invite | **Invite Kuba**   | An ordinary friend invite to your session. Kuba gets the usual invite and the usual join screen, with "move my drinks" or "keep them". |
| Kuba is in a shared session, and you aren't              | **Ask to join**   | Kuba's card changes to "Tomas would like to join". **Let Tomas in** sends the ordinary invite.                                    |
| Each is in a different shared session                    | none              | No match is made. Neither could join without leaving people behind.                                                                |
| Both are already in the same one                         | none              | No match is made.                                                                                                                   |

Under the main button: **Not now**, and a quieter **Stop matching with Kuba**, which turns that friend off.

- A card goes away after an hour, when you answer it, when either session ends, or when an invite from that friend arrives (the invite takes its place).
- "Not now" isn't sent to anybody. Neither is not answering.
- One pair is told once. They hear about each other again only when one of them starts a new session.
- At most one push in 30 minutes, whoever it's about. The rest wait on Home.

### 3.4 Per friend

- The switch in Nearby friends, and the same switch in the menu on a friend's profile.
- Unfriending or blocking turns it off for both, and it stays off if you become friends again.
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
};
```

`POST /v1/nearby/settings` with `{enabled?: boolean, friends?: Record<UserID, boolean>}`. Answers with a `preferences` merge. Ids that aren't friends are skipped. `enabled: false` also deletes the caller's square. Switching a friend off, or everything off, removes the caller's own cards.

### 4.3 Sending a square

`POST /v1/nearby/ping` with `{sessionId, cell: {z: 15, x, y}}`. The answer always sets the caller's whole `nearbyMatches` (§4.4), so every ping also repairs a client that missed something.

Refused with 403 `nearby_off` when the caller hasn't turned it on, 409 `session_not_live` when the session isn't theirs, isn't running or is private, and 403 `nearby_unavailable` when the server's kill switch is set (`config/feature_flags/NEARBY_FRIENDS` is `false`). Everything else that stops a match answers exactly like "nobody is near".

The server then:

1. Applies the limits in §5.2 and stores the square, replacing the last one.
2. Reads the squares of the friends the caller picked. Only those, by id: there is no way to look people up by place.
3. For each one that touches and is at most 30 minutes old, checks: friends both ways, picked both ways, turned on both ways, no block, no ban, no "hide my data" either way, both sessions live and not private, not in the same shared session nor in two different ones, not matched already.
4. Creates the match in a transaction, so two pings at once make one match and one notice.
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
    /** You asked to join theirs */
    asked_by_me?: true;
  }
>;
```

- `GET /v1/nearby/matches` answers with a `set` of the whole key. The app reads it when it comes to the front during a live session with this turned on.
- `POST /v1/nearby/dismiss` with `{friendId}`: takes the caller's card away and nothing else.
- `POST /v1/nearby/ask` with `{friendId}`: for `action: "ask"`. Marks the match and notifies the friend, once. The answer is the same whether or not the friend can still be asked.
- `POST /v1/nearby/clear`: deletes the caller's square and their own cards. Sent on sign-out and when the system permission is gone.
- Inviting uses the existing invite route. Nothing in `nearbyMatches` is needed to send it, and it gives no right to anything.

### 4.5 What the server stores

Everything under one root, closed to clients in the database rules:

```
nearby/pings/<uid>            {z, x, y, at, session_id}
nearby/matches/<pair>         {at, expires_at, users, sessions, per-person state}
nearby/quota/<uid>            {since, jumps, last_push_at}        no location in it
```

- **Deleted when the session ends**, whichever way it ends: ended, discarded, replaced by a new one, left, removed from, closed by the host, closed automatically, deleted account. A job every 15 minutes removes anything a crash left behind, any square past 30 minutes, and any match whose sessions aren't both live.
- **Not in the daily backup.** The backup copies the whole database, so `nearby` is taken out of the copy before it's packed and uploaded.
- **Not in the update log.** Live updates are normally stored so a phone can catch up later. These are sent without being stored; the app asks for the current list instead.
- **Not in the notification list's records** (L11).
- **Not in logs.** The server doesn't log request bodies. The app logs its requests, so the ping is excluded there by name, as the realtime sign-in already is.

---

## 5. Threat model

Who could misuse this, and what stops them. The first group is the one that matters most: people you know.

### 5.1 Threats and answers

| Threat                                                                 | Answer                                                                                                                                                                                                                                                     | What's left                                                                                                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stalking by a friend or an ex**                                      | Off by default, friend by friend, both ways. Never automatic for new friends. No map, no distance, no history. Only while your own session runs. Whoever learns that you're near is shown to you at the same moment.                                         | A friend you picked can learn that you're out within a kilometre or two.                                                                                                |
| **A friend you no longer want near you**                               | Their switch, "Stop matching" on the card, "Hide my data", unfriend and block all end it at once and silently.                                                                                                                                             | They may already have a card, which runs out within the hour.                                                                                                            |
| **Someone else turns it on, on your phone**                            | Home says it's on during every session, with Turn off beside it. The system shows its own location indicator.                                                                                                                                              | Someone with your unlocked phone can already read your diary.                                                                                                            |
| **Pressure to turn it on**                                             | Kiroku never shows whether a friend has it on, never suggests asking them, and never says why there's no match.                                                                                                                                             | Pressure outside the app.                                                                                                                                                |
| **Reading a place out of the notice**                                  | It says "might be nearby" and nothing else. Same words at 50 m and at 1.5 km. Once per pair of sessions, so no string of notices to follow. The card ends on its own clock, not when you leave.                                                              | "Near me, in the last half hour" is what the feature is. A friend at home learns you're in their part of town.                                                           |
| **Faking a location to search for someone**                            | Limits on jumping around (§5.2), one notice per pair of sessions, and the person searched for is notified too, so a search shows. A fix that Android marks as fake isn't sent; the limits are the real protection, because that check is easy to get around. | A picked friend with a changed app gets a few guesses a night, each 2 km wide, and only succeeds by announcing themselves.                                                |
| **Learning who switched them off**                                     | Every reason for "no match" gives the same answer. An ask to someone who switched off looks unanswered.                                                                                                                                                    | None known.                                                                                                                                                              |
| **Getting into a session uninvited**                                   | A match gives no access. The way in is the existing invite with its own checks.                                                                                                                                                                             | None beyond invites today.                                                                                                                                               |
| **Our own database or a backup leaking**                               | One square per person with a running session, half an hour old at most. No coordinates, no history, nothing in backups or logs.                                                                                                                             | Whoever reads the live database sees squares about 800 m wide for people out right now.                                                                                  |
| **Reading it as "go and drink"**                                       | Only people already in a session. Plain words. No streaks, counts or repeated notices.                                                                                                                                                                      | A reviewer at a store may still ask. The answer is in §7.                                                                                                                 |

### 5.2 Limits, all on the server

| What                                                              | Limit                                                                  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Moving to a different square                                      | once in 4 minutes. An earlier move is ignored and the old square stays |
| A jump (further than one square, or a session's first square)     | 6 in 12 hours. After that nothing is stored until the window passes    |
| Notices per pair                                                  | one per pair of sessions                                               |
| Pushes per person                                                 | one in 30 minutes                                                      |
| Requests                                                          | 20 a minute for each person, across the nearby routes                  |

Moving to a touching square isn't a jump. Somebody sitting on the edge of two squares flips between them all evening, and that mustn't use up their limit. It also means a search one step at a time goes no faster than walking.

Running into a limit answers like "nobody is near".

---

## 6. Look

Everything uses what's there: `SessionInvitesCard` for the card, the join screens' layout for the screen, `PrivacyScreen` for the settings.

- **Card:** same row, photo, height, round decline and small yellow button as a session invite. Several matches fold up the same way. If there's an invite as well, the invite is on top.
- **Screen:** the photo, the title, one short paragraph, and the buttons fixed at the bottom, stacked.
- **Slim line on Home:** one line of small supporting text with a location mark at its left and "Turn off" at its right. No card behind it.

### Texts

| Where                 | English                                                                                                          | Czech                                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Name                  | Nearby friends                                                                                                   | Přátelé poblíž                                                                                                        |
| Card and push, title  | Kuba might be nearby                                                                                             | Kuba je možná poblízku                                                                                                |
| Card, second line     | Start a shared session?                                                                                          | Spustit společnou relaci?                                                                                             |
| Push, second line     | You both have a session running. Start a shared one?                                                             | Oběma vám běží relace. Spustit společnou?                                                                             |
| Asked, title          | Tomas would like to join                                                                                         | Tomas se chce přidat                                                                                                  |
| Buttons               | Join · Invite Kuba · Ask to join · Let Tomas in · Not now · Stop matching with Kuba                              | Připojit se · Pozvat · Požádat o připojení · Pustit dál · Teď ne · Přestat upozorňovat na Kubu                        |
| Home line             | Nearby friends is on · Turn off                                                                                  | Přátelé poblíž jsou zapnutí · Vypnout                                                                                 |

The final wording goes through the glossary and copy rules in `contributingGuides/COPY_VOICE.md`. Czech avoids verbs and cases that need a person's gender or an inflected name where it can.

---

## 7. Stores and privacy texts

No new dependency and no new permission: `expo-location`, both Android location permissions and the iOS permission are in the app for location per drink. The iOS permission text changes, because today it speaks only about drinks.

| Where                         | Change                                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS permission text, en + cs  | Covers both uses, each only when turned on. In this PR.                                                                                                                                              |
| `PrivacyInfo.xcprivacy`       | Coarse Location added beside Precise: linked, app functionality, no tracking. In this PR.                                                                                                           |
| App Store privacy label       | Add Coarse Location with the same answers. By hand, before the flag goes on in a store build.                                                                                                       |
| Play, Data safety             | Approximate location: collected, optional, app functionality, not "processed ephemerally" (it's kept for up to 30 minutes). By hand.                                                                 |
| Play, content rating          | "Shares precise location with other users" stays **No**: friends get "might be nearby", never a location.                                                                                           |
| Play, precise location form   | Google wants every app that asks for precise location to declare it by 27 January 2027. Kiroku already does, with or without this feature.                                                           |
| kiroku.cz/privacy             | Needs a paragraph: what is sent, to whom it's shown, for how long. Before the flag goes on.                                                                                                          |
| Review notes, both stores     | How to see it with two accounts; that it's off by default, deleted with the session, and reaches only people whose session is already running.                                                       |

**Android asks for both precise and approximate together.** Asking for precise alone, as the app does today, can be ignored by Android 12. This PR changes the shared permission helper, so location per drink gets the fix too.

---

## 8. Turning it on

1. The API goes to production first. Nothing calls it.
2. `SHARED_SESSIONS` is on for the same people. Without it this flag does nothing.
3. Two phones, one evening: the square size, the 30 minutes, and what basements do.
4. The store forms and the privacy page (§7).
5. `NEARBY_FRIENDS` in the remote config. Setting it to `false` there stops the server too.

---

## 9. Decisions for Petr to confirm

1. **"Coarse" means what leaves the phone, not the system's approximate setting** (§2.3). The other way is honest only as "somewhere in the same city".
2. **About 800 m, and 30 minutes** (§2.4).
3. **You have to have a session running yourself to hear about a friend.** Somebody who isn't drinking is never told.
4. **Friends are picked one by one, and new ones start off** (L4). Fewer people will use it than with "all friends", and that's the price of it being safe with friends made by joining a stranger's session.
5. **"Might be nearby", without "drinking"** (L8, L12), instead of "is drinking near you".
6. **Accepting is an invite, so both say yes** (L9).
7. **It leaves no trace in the notification list** (L11).
8. **The line on Home during every session** (§3.2).

## 10. Later

- **Bluetooth as a second signal** for "at the same table", if people want it for that.
- **An off switch for one evening** without losing the friends picked. Turning off keeps the list today.
- **Offering the shared session's name** in the card, once there's a reason to choose between several.
