# Friend suggestions

A row of people on Home the user may know, picked from the friends of their friends. Swiping it sideways shows more, one tap sends a friend request. The idea is Strava's "Suggested friends" in the feed.

Asked for on 2026-12-26. Everything below that isn't in the request is a proposal until it is confirmed, see §9.

Flag: `FRIEND_SUGGESTIONS`, off in every build, internal ones included, until kiroku-api's suggestion routes are on production. Its server half is in kiroku-api.

## 1. What the user gets

1. A row "People you may know" in Home's feed, after the second session.
2. Up to ten people, best guess first. Each card has a photo, a name, how many friends the two share and who they are, and "Add friend".
3. A swipe shows the next people. The last card leads to the friend search.
4. "Add friend" sends the request at once. The card says "Request sent" and stays where it is, so nothing moves under the finger.
5. The X on a card means "don't suggest this person". It holds for good.
6. The row's menu hides it for 30 days, or opens the settings.
7. Two switches in Settings, Privacy: "Show me friend suggestions" and "Suggest me to friends of my friends".

## 2. What other apps do

Read on 2026-12-26. Placement, dismissal and opt-outs come from the apps' own pages. How their cards look is from memory and wasn't checked on a phone.

| App       | Where                     | Explains itself with | Dismissing                                                                                              | Stop being suggested    |
| --------- | ------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------- |
| Strava    | feed, Find Friends, email | follows in common    | a person comes back [after 28 days][strava]; the row [can't be removed][strava]                         | none found              |
| Instagram | several places, "See all" | who follows them     | [a person or the whole row][instagram]                                                                  | [yes][instagram-optout] |
| Facebook  | feed and elsewhere        | mutual friends       | [less often, never for good][facebook]                                                                  | none found              |
| Snapchat  | Add Friends list          | mutual friends       | a person                                                                                                | [yes][snapchat]         |
| LinkedIn  | My Network                | mutual connections   | [the last 500 removed stay away][linkedin]; people often seen and never added [sink][linkedin-discount] | none found              |
| BeReal    | friends screen            | mutual friends       | not documented                                                                                          | contact sync only       |
| Untappd   | nothing documented        |                      |                                                                                                         |                         |

What we took:

- **In the feed, with a card cut off at the edge.** A partly visible card is the cue that there's more to the side ([Apple][apple], [NN/g][nng]). NN/g also asks for the last card within three or four swipes, which is where ten comes from.
- **The reason is on the card.** A count alone says little when it's one, so the card names the friends too.
- **A dismissal that holds.** Strava's 28 days suit a graph of millions. In a small one the same few people would keep coming back.
- **A way to hide the row and a way out of it.** People complain about both missing elsewhere.
- **No contacts.** Uploaded address books are behind most of the surprise in other apps, and European guidance [names repeated import prompts][edpb] as a deceptive pattern.

Nobody publishes how deep in the feed the row sits or how often it shows. §4 is our own answer.

## 3. Who is suggested, and in what order

The server decides, the app only draws.

- **Friends of friends, nobody else.** There are no popular people and no strangers to fill the row. An account without friends gets no row; the invite link and the search are for that.
- **Order: resource allocation.** Each shared friend counts as one divided by the number of friends they have. Somebody you both know who knows five people says more than somebody who knows sixty. It's the best of the simple formulas in [Lü and Zhou's survey][survey], and it also came out first when we hid friendships in our own graph and asked each formula to find them again, ahead of a plain count, Adamic-Adar, Jaccard and popularity.
- **Left out:** friends, pending requests either way, anybody dismissed by either of the two, blocked or hidden people, people who opted out, closed and banned accounts, and accounts nobody has opened for half a year. A request to those would never be answered.
- **An ended friendship or request isn't suggested again,** to either side.
- **Drinking never counts.** Not what, how much, when or where somebody drinks, and the row never says so. Shared sessions and crews could be honest reasons one day ("You're both in Friday crew"), but there isn't enough of either yet.

**What a card gives away.** That this person uses Kiroku, has opened it within the last half a year, and is a friend of these friends of yours. Friends can already open each other's friend lists, and the profile behind the card already shows the friends you share. Hiding your sessions from everybody also takes you out of the row, and the switch in Privacy does only that.

## 4. When the row is there

Logging a drink comes first. The row never sits above the calendar, the live card or an invite, and the plus button stays where it is, over everything.

**Where.** After the second session in the feed. With fewer sessions it goes after the last one, and with none right under the calendar. While the feed is switched off it goes under the calendar. When there are fewer than two sessions and older ones are still on their way, the row waits for them, so they don't push it down.

**Not at all:**

| When                                           | Why                                                    |
| ---------------------------------------------- | ------------------------------------------------------ |
| a session is live                              | the screen belongs to logging                          |
| no session logged yet                          | the welcome says one thing: how to log the first drink |
| the feed's one-time screen is due              | one new thing at a time                                |
| nobody to suggest, or the server didn't answer | no empty box, no gap, no error                         |
| hidden for 30 days, or switched off            | the user said so                                       |
| the row is resting                             | see below                                              |

**Resting.** A row nobody touches turns into noise. After five days on which it was on screen without a tap or a swipe, it stays away for the next 14 days, then starts over. On the fifth day itself it stays where it is. Any use of it starts the count again, and the day of the use doesn't count. A day counts once, however often Home was opened. This is kept on the device (`ONYXKEYS.FRIEND_SUGGESTIONS_PACING`).

Without the feed no days are counted, so the row under the calendar never rests. A plain scroll doesn't tell what's in view, and the feed is on for everyone, so measuring it there isn't worth it.

**Fresh people.** The app asks once a day, when Home comes into view, and draws the stored answer until then. While the row rests, is hidden or is off, it doesn't ask. A read that failed is tried again after ten minutes at the earliest, the next time Home comes into view. The privacy page asks too when it's opened, if the device has no answer yet or its answer says "off": whether suggestions are switched off comes only with the answer, and it may have been changed on another device.

## 5. The look

![Home as it opens, the row in light, in dark and in Czech](images/friend-suggestions.webp)

![A sent and a refused request, the end of the row, its menu, Privacy, a stranger's profile](images/friend-suggestions-states.webp)

The cards are the feed's own: same surface, same corners. The heading is a heading of the feed's text, not a bar.

```text
People you may know                      ...
┌───────────────┐ ┌───────────────┐ ┌──────
│             x │ │             x │ │
│     (64)      │ │     (64)      │ │     (
│  Terka Nová   │ │  Ondra Malý   │ │  Klár
│ 3 friends in  │ │ 1 friend in   │ │ 2 fri
│    common     │ │    common     │ │    co
│ Kuba, Jana, … │ │     Kuba      │ │   Jan
│ [Add friend ] │ │ [Request sent]│ │ [Add
└───────────────┘ └───────────────┘ └──────
```

| Part         | Measure                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| Card         | 152 wide, all cards equally high, 8 between them, corners 12, `theme.cardBG`                              |
| Cut-off card | on a 393 wide phone two cards and about 40% of the third show; between 360 and 430 the third always peeks |
| Row          | runs to both edges of the screen, the first card starts at Home's 16                                      |
| Photo        | 64, round                                                                                                 |
| Name         | one line, strong                                                                                          |
| Reason       | the count, and under it the names of up to three shared friends on one line                               |
| Button       | the small neutral button, full width of the card. Yellow belongs to the plus button                       |
| X            | top right, a 12 icon in the icon colour with a full-size touch target                                     |
| Last card    | "Looking for someone else?" and "Find friends", same size                                                 |

- In the apps the row snaps to a card's edge and still lets a fling pass several. On the web a swipe stops where it stops.
- Tapping the photo or the name opens the profile. A stranger's profile had no way to add them, so with the flag on it has "Add friend" too. Not after a request of theirs was waiting there: the button would come up where Decline was, and stays away for the rest of the visit.
- A mouse can't drag the row, so where there is a hovering pointer two small arrows appear in the heading, unless all the cards fit.
- A refused request is told in its card, in place of the reason, and the button is back to try again. The usual red line with its own X would make every card in the row taller.
- A card that leaves is gone at once and the next ones move up, without an animation. For a moment after that no tap is taken, so a double tap doesn't hit the neighbour.
- A screen reader hears the heading, then for each card one sentence with name and reason, "Add friend, Terka Nová" and "Don't suggest Terka Nová".
- With large text the cards grow in height, together.

## 6. Words

| Where     | English                                                                                        | Czech                                                                          |
| --------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Heading   | People you may know                                                                            | Koho možná znáte                                                               |
| Reason    | 1 friend in common / 3 friends in common                                                       | 1 společný přítel / 3 společní přátelé / 5 společných přátel                   |
| Button    | Add friend                                                                                     | Přidat                                                                         |
| Sent      | Request sent                                                                                   | Žádost odeslána                                                                |
| Refused   | Couldn't send the request. Try again.                                                          | Žádost se nepodařilo odeslat. Zkuste to znovu.                                 |
| Last card | Looking for someone else? Find friends                                                         | Hledáte někoho jiného? Najít přátele                                           |
| Menu      | Hide for 30 days, Suggestion settings                                                          | Skrýt na 30 dní, Nastavení návrhů                                              |
| Setting 1 | Show me friend suggestions. On Home, picked from the friends of your friends.                  | Navrhovat mi přátele. Na domovské obrazovce, z přátel vašich přátel.           |
| Setting 2 | Suggest me to friends of my friends. They see your name, your photo and the friends you share. | Navrhovat mě přátelům mých přátel. Uvidí vaše jméno, fotku a společné přátele. |

"In common" rather than "mutual", because the profile behind the card says "Common friends".

## 7. How it's built

- **Data.** `GET /v1/friends/suggestions` sets `ONYXKEYS.FRIEND_SUGGESTIONS` (`{items, fetched_at, snoozed_until?, is_off?}`) and merges the people's public profiles into `userDataList`. An item is `{rank, mutual_friend_count, mutual_friend_ids}`; the ids are the user's own friends, so the app already has their names.
- **The app filters again.** The answer can be a day old or arrive while a request is still queued, so friends, blocked people and anybody with a pending request are dropped on the device. So are people without a name, as a card has to say who it is. Somebody asked from the row stays on it, as "Request sent" and in the same place, until the next day's answer: `is_asked` on their item, which only this device has.
- **Writes go through the queue** like every other: `dismiss`, `snooze` and `enabled` under `/v1/friends/suggestions`, and `POST /v1/privacy/suggestions`. They work offline. A dismissed card stays away even if the write is refused, but then only until the next day's answer. What the user does while an answer is on its way (asking, dismissing, hiding, switching off) is put back on top of it, as the server may not have known. Not the switch in Privacy, though, if the server has refused it by then.
- **Without the routes** (an older server) the read answers 404. The app takes that as "nobody", asks again on the next launch, and shows nothing.
- **In the feed** the row is a list row of its own with its own type, put in by `withSuggestionsRow`. It isn't a session: "3 new from friends" and the paging don't count it.
- **State that must outlive the row** (who was asked from it, what was dismissed, how far it was scrolled) is kept outside it, in Onyx or in `useFriendSuggestions`, because the list unmounts what scrolls away.

## 8. Not built

- Contacts, other networks, push or email about suggestions: out of scope.
- A list of all suggestions. Ten fit the row, and the search is one tap away.
- Refreshing the moment somebody accepts. Their friends show up with the next day's answer.
- Counting how many requests come from the row. The server can't tell them from others today.
- Crews and shared sessions as reasons, see §3.

## 9. Decisions to confirm

| #   | Decision                                                                   | Instead of                                     |
| --- | -------------------------------------------------------------------------- | ---------------------------------------------- |
| 1   | After the second session, never above the calendar                         | top of Home, or the Friends tab                |
| 2   | Away while a session is live and until the first session is logged         | always there                                   |
| 3   | Rests 14 days after five days without a touch                              | every day                                      |
| 4   | One shared friend is enough                                                | two or more, which would leave most rows empty |
| 5   | A dismissed person never comes back, and neither is suggested to the other | Strava's 28 days                               |
| 6   | An ended friendship or request counts as a dismissal                       | starting over                                  |
| 7   | Everybody can be suggested unless they switch it off                       | asking first                                   |
| 8   | The card names the shared friends                                          | the count alone                                |
| 9   | Accounts not opened for half a year are left out                           | suggesting everybody                           |
| 10  | Neutral "Add friend" buttons                                               | yellow ones, which would compete with the plus |

[strava]: https://support.strava.com/en-us/articles/15402047-how-does-strava-use-my-synced-contacts-and-connections
[instagram]: https://transparency.meta.com/features/explaining-ranking/ig-suggested-accounts/
[instagram-optout]: https://help.instagram.com/530450580417848
[facebook]: https://transparency.meta.com/features/explaining-ranking/fb-people-you-may-know/
[snapchat]: https://help.snapchat.com/hc/en-us/articles/35382503314580-What-is-Find-Friends
[linkedin]: https://www.linkedin.com/help/linkedin/answer/a550116
[linkedin-discount]: https://engineering.linkedin.com/teams/data/artificial-intelligence/people-you-may-know
[apple]: https://developer.apple.com/design/human-interface-guidelines/scroll-views.md
[nng]: https://www.nngroup.com/articles/mobile-carousels/
[edpb]: https://www.edpb.europa.eu/system/files/2023-02/edpb_03-2022_guidelines_on_deceptive_design_patterns_in_social_media_platform_interfaces_v2_en_0.pdf
[survey]: https://arxiv.org/pdf/1010.0725
