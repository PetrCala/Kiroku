# Session replay

A tap on a friend's session in Home's feed opens its page, and the night plays once on the page's own number block: the bar under the number fills block by block, the units count up and the drink counts follow. Nothing is added to the page for it, except on a timed night (§8), which has a section, "The night", above its drinks. Photos added on such a night step in on the top of the page as the play gets to them (§9). Your own session page has the same top and plays the same way (§1.1).

Four things are Petr's decisions of 2026-12-28, and one of 2026-12-29. The motion is **forward only**: the page arrives empty and fills, and a rewind before it was turned down. **Photos step through the night** (§9), and one with no time inside the night doesn't step (2026-12-29). **Your own session page may take the friend's page's top and the replay** ("Yes, build step 2"). And on a timed night **friends may see whole hours** (§8). Everything else in this file is a default nobody has confirmed yet, listed in §5. That includes how the top sits on your own page.

Flag: `SESSION_REPLAY`, off in every build, internal ones included (§6). It has no server half.

All four steps are built: the play on a friend's session page, the same on your own, nights with real times (§8) and photos (§9). They share the contract in §4.

## 1. What the user gets

1. A session page whose night can play arrives with the number at 0, the bar empty and the drink counts hidden. The rest of the page is there as it is today: the name, the photo, the list of drinks.
2. Once the page is in and has its data, the blocks land from the left, in the order and the colours the bar already has. The number shows the units of every block that has started to land. A drink type's count appears with its first block and goes up with each.
3. Then it rests and nothing moves again. The end of a play is the page as it is today.
4. A tap on the number of a page at rest plays the night again, from empty.
5. Any other touch, or a scroll, puts the block at rest at once. A play ends in its end state, and one that hasn't begun yet, because the page is still coming in, never does. The touch still does what it would have done: a button is pressed, the page scrolls, back closes the page.
6. It plays by itself the first time a session is opened on a device, from every way into the page. After that the page opens settled and only the tap plays it.
7. A switch in Settings, Preferences: "Replay sessions when I open them", on until somebody turns it off.

The page never waits for the replay and never plays on its loading spinner. Two units and twenty get the same motion. There's no effect at the end, no sound and no haptics.

A screen reader gets nothing new. The number block is hidden from it as before, and the page's label says the settled numbers.

### 1.1 Your own session page

With the flag on, your own session page opens with the top a friend's page has, and the night plays on it by the same rules.

- **The number and the bar stand where the row of three stats stood.** They say what the row said: how long, how many units, and the drinks, by type where the row had one total. The bar runs edge to edge under the number, as on a friend's page.
- **A session with photos has the photo on top with the number on it**: the same pager, dots, shade and count. A tap on a photo opens it in the viewer, where your own photo can be removed as it can from the photo section.
- **The page's own header stays**, with back, edit and the menu where they are. The photo starts under it and has no round back button. The count sits 16 from the photo's top, which is where a friend's page has it under the status bar.
- **The name and the day stay centred**, above the number or under the photo, with the notice for a session you're no longer in. There's no avatar row.
- **Everything for managing the session stays**: the photo section with its tiles, add and remove, the people you were with, the drinks, the note, the details and Confirm. So a session with photos shows them twice, large on top and as tiles where they're managed.
- **The top shows the photos that are on the session.** One that is still uploading shows in the photo section only, until it's there.
- **A photo is on top only when there's something to show it from.** While its url is on its way its place is kept. When the url can't be had (no connection, or the request is over and brought none) the photo is left out, and with none left the page opens with the number under the name, as for a session without photos. The photo section below says why, as it does with the flag off. When the connection is back the page asks again, and the photo takes its place. A photo whose image won't load gets one fresh url and leaves the top the same way when that fails too. Its tile in the photo section stays, blank and with no word on why, as it does with the flag off.
- **A screen reader** hears the numbers in one label with the name and the day, since the number block is hidden from it here too.

The top comes with the flag, not with the switch: with the switch off the page has the new top and nothing plays on it. It is the flag as it was when the screen opened. A flag that arrives while the page is open leaves it the page it is, with its row of stats, and the new top comes the next time the page opens.

A session that is still running and a shared one get the top too. A shared session shows your own drinks on it, as the row of stats did.

## 2. How a play goes

- **Length.** 400 ms plus 80 ms for each block of the bar, 1,400 ms at most. Three blocks take 640 ms, eight take 1,040 ms, thirteen or more take 1,400 ms.
- **Pace.** Even. Block `i` of `n` starts to land at `i / (n - 1) * (duration - 140)` ms, so the first starts with the play and the last has landed when it ends.
- **A block landing.** It's uncovered from its left edge over 140 ms, easing out.
- **A block** is a block of the bar as it's drawn at rest. A drink is one, a half drink is a shorter one, and a night past 48 drinks plays its merged blocks. A drink that counts 0 units has no block, and its count comes in with the next block, or with the last.
- **The number** on the way is the units that have landed, to two decimals like the session's own number. After the first of two wines of 1.5 units it reads 1.5, and ten small beers read 0.5, 1, 1.5 and so on up to 5. A drink count goes the same way, so half a drink brings half. The last step is the session's own number and counts to the digit.
- **The row** is laid out as the row at rest in every frame. The drink counts have their settled places from the empty frame on and never wrap another way. The number steps from the left edge of its place, and the words beside it follow its width: after 2 on the way to 15 they stand a figure closer, after 4.5 on the way to 6 a little further out. At rest everything is where the page has it without a replay, and no room is kept for anything. The words never lie over a count: in a row whose counts come right up to them, a number on the way that is wider than the settled one (10.5 on the way to 15) leaves the words no room, and for those blocks they aren't shown.

## 3. When it plays, and what the device keeps

The page opens settled, with no play, when any of these holds:

- the flag is off
- the switch is off
- Reduce Motion is on
- the bar has fewer than two blocks
- the session is a blackout
- the session has played on this device before (this one stops only the play that starts by itself)

In the first five cases a tap on the number does nothing either.

Two values are kept on the device. Neither is sent anywhere.

| Onyx key                  | What it holds                                                                                                                                                             | Through a sign-out            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `SESSION_REPLAY_PLAYED`   | The sessions that have played, for each signed-in user, named the way the feed names its items, each with the time. The latest 500 a user (`PLAYED_LIMIT`) are remembered | Dropped, like the feed's list |
| `SESSION_REPLAY_AUTOPLAY` | The switch. Missing means on                                                                                                                                              | Kept, like the theme          |

A session is marked when its play starts, whoever started it, so a play that a touch cut short doesn't come back by itself. A session whose play never started, because a touch settled the page first or storage answered too late, isn't marked and plays the next time its page opens. A session that falls off the end of the list would play once more.

Both values are read from storage, and storage can answer late. Whether a session plays is settled before its play starts:

- Until both are read, and the app knows who is signed in, the block stays empty and nothing begins, even when the page is in. The block is empty and not full during this wait because the other order is the one that must never show: a full bar that then empties to play.
- When they're read, the session plays, or the block fills in at once because the session was played before or the switch is off. So a session played before can show an empty block for the moment before storage answers. That is the worst that shows.
- If they aren't read 1,000 ms after the page opened (`CONST.SCREEN_TRANSITION_END_TIMEOUT`, the wait a page gives its own arrival), the page opens settled, without a play.

Once a block has been drawn at rest it never starts by itself, so storage or a flag that arrives late can't empty it.

Your own page waits for your session and your preferences the way a friend's page waits for theirs: until both are on the device nothing begins, and drawn without preferences every drink would count 0 units. Right after you end or save a session and land on its page, it plays, because that is the first time the session's page opens on the device. Not so for a session whose page was opened while it was still running: its card in the feed opens this page whether it's running or not, the play there marks the session as played, and when you end it later its page opens settled, with the tap on the number left to play it.

## 4. The contract for the later steps

### 4.1 One clock

`time`, a Reanimated shared value: milliseconds since the play began.

- It runs evenly on the UI thread from 0 to `timeline.duration`. Easing belongs to what is drawn from it.
- It stands at 0 while the page is arriving or loading. That's the empty frame.
- At rest it stands at `PLAY_MAX`, which is at or past the end of every timeline. Whatever draws from it then draws the settled night, also when the night under it changes.
- Everything a play moves is drawn from this one value. No piece keeps a timer or an animation of its own. A later step adds things that read the clock, never a second clock.

### 4.2 One timeline

Plain data, worked out once for a play on the JS thread and readable inside a worklet. `src/libs/SessionReplay/index.ts`.

```ts
type SessionReplayStep = {
  at: number; // ms into the play at which this block starts to land
  units: number; // the number shown from then on: the units landed, to two decimals
  counts: number[]; // the drink counts shown from then on, in the order of numbers.drinkCounts; 0 means hidden; half a drink brings half
};

type SessionReplayTimeline = {
  duration: number;
  steps: SessionReplayStep[]; // one for each block of numbers.drinkBlocks, in their order
};

getSessionReplayTimeline(numbers: SessionNumbers, lands?: number[]): SessionReplayTimeline | undefined;
```

- `undefined` means nothing plays: fewer than two blocks, or a blackout.
- Every "when" is in `at`. Nothing that draws works a time out from an index. Without `lands` the pace is even (§2). A step with its own rhythm passes `lands`, one moment for each block, and changes nothing that draws. A list of another length is ignored.
- The last step is the settled block exactly: its `units` is `numbers.units` and its `counts` are those of `numbers.drinkCounts`. The steps before it are rounded to two decimals, like the session's own number.
- `SessionNumbers` has an optional `blockDrinks`, the drinks each block stands for, because a block alone is units and a colour. `getSessionNumbers` fills it, only the timeline reads it, and numbers without it play with every count whole from the start.
- A later step adds optional fields to the timeline. A timed night adds `night` (§8.4), and its photos add `photos` (§9.5).

### 4.3 A frame is a pure function

All four are worklets with no React in them, in the same file.

```ts
getSessionReplayFrame(time, timeline): {landed: number; units: number; counts: number[]};
isSameSessionReplayFrame(a, b): boolean;
getBlockGrowth(time, timeline, index): number; // 0 to 1, eased out over 140 ms from the block's `at`
getRevealedShare(time, timeline, shares): number; // each block's share of the bar times its growth, added up; 1 from the end on
```

`landed` is how many blocks have started to land, and the number and the counts are those of the last one that has. A block has started once its `at` has passed, so at `time` 0 nothing has and the frame is empty. At `time >= duration` the frame is the settled block, every block is whole and the bar is uncovered whole.

On a timed night a frame also has its clock, `clock` (§8.4).

**What the number row shows comes through `getSessionReplayFrame` and nowhere else.** `SessionReplayNumbers` calls it on the UI thread and hands the frame it returns to the row. A step that changes what a frame holds changes this function, `isSameSessionReplayFrame` and what the row draws from a frame, and nothing between them.

### 4.4 Drawing

```ts
type SessionReplayDrive = {
  time: SharedValue<number>;
  timeline: SessionReplayTimeline;
};
```

`SessionNumberBlock` and the bar under it (`SessionScale`) take an optional `replay?: SessionReplayDrive`. Without it they draw what they always drew, with the same output and the same test ids, and pay nothing. The feed card, the photo viewer and the joined rows never pass it. With it they draw the frame at `time`. The photo on the top (`SessionPagePhotos`) takes the same drive for its photos (§9.2, §9.3), and so does the line of a timed night (§8.3).

**With the clock at the end, the same views draw the block at rest**: the same number, counts and blocks, laid out as a block without a drive lays them out. So a page keeps the drive when a play ends (§4.5), and the end of a play replaces no view. A view replaced under a finger can cut a scroll short, which is why.

- **The bar is uncovered by one edge.** The blocks are the ones drawn at rest and don't move. A window around them slides in from the left while they are held in place inside it, so the bar shows up to `getRevealedShare` of its width. That's two moving views however many blocks there are, moved by transforms with no layout, which is what an old phone with 48 blocks needs. The window needs the bar's width, measured once, and shows nothing until it has it. From the end of the play on it lies in its place, moved by nothing, and needs no width. One difference from a view for each block: when blocks land faster than one takes to land (seven or more), what's seen is one front moving along the bar, not several blocks half grown.
- **The number and the counts step with a render.** Text can't be changed from the UI thread. `SessionReplayNumbers` works the frame out there and has the row drawn again each time it becomes another frame, so a play costs at most one small render for each block. It keeps no clock of its own. Its first frame is where the clock stands when it comes up, so a block that comes up at rest is full from the start. This is the one piece of a play that isn't drawn on the UI thread.
- **The row is laid out as the row at rest in every frame** (§2). An unseen copy of the settled number and the words beside it takes their room, so the counts get exactly the room they have at rest. What's seen lies over that copy from its left edge, in a row of its own: the stepping number and, after it, the words. Each count lies the same way over an unseen copy of the settled count, and a count that hasn't come yet is in its place, unseen. With the settled numbers the seen ones lie exactly on their copies, which is the row at rest. The copies are hidden from screen readers on iOS, Android and the web.
- **The words give way to the counts.** The row works out the free room between the place of the number with its words and the leftmost count, and the seen number and words may reach that far: right up to the count, never over it. The room comes from sizes alone (how wide the counts' room is and how wide the counts are), because a browser reports a view's layout only when its size changes, and a count that moves when a window is resized keeps its size. Counts on more than one line are taken to fill their room. The words are the second thing in a wrapping line whose first is as high as the row, so when they don't fit after the number they go under it, where nothing is shown. The number itself is never cut. A later step that changes what stands beside the number during a play changes what's seen and leaves the copy as the row at rest.
- The words beside the number ("units", the duration) keep their settled wording during a play, but for a timed night's clock, which stands in the duration's place while it plays (§8.2).

### 4.5 The page's side: one hook

```ts
useSessionReplay({sessionId, ownerID, numbers, night?, photos?, isReady}): {
  drive: SessionReplayDrive | undefined;
  nightPhotos: SessionReplayPhoto[] | undefined;
  isPlaying: boolean;
  canReplay: boolean;
  replay: () => void;
  finish: () => void;
};
```

- It knows nothing about the page that calls it.
- It owns every reason not to play (§3) and both values on the device. A page reads the flag and the switch through it, never by itself. One thing is read beside it: whether your own page has the new top at all is the flag as `SessionSummaryScreen` read it when the screen opened (§1.1). Whether anything plays on that top is the hook's word alone.
- `night` is the session's timed night (§8), worked out from the same `numbers`. With it the night plays in its own rhythm and has a clock; left out, it plays evenly.
- `photos` are the photos on the top of the page with their times, oldest first (§9.1). They only count together with `night`.
- `isReady` is the page's word that the session and its owner's preferences are there and the page has arrived. The clock starts then, if storage has been read (§3).
- `drive` is there from the block's first frame when the session is going to play by itself, and stays for the life of the page: at rest its clock stands at the end (§4.1). A session that opens settled has no drive until its night is played, so the block of such a page changes over to the driven views on a tap, never under a scroll. The drive goes when the night can no longer be played: the flag, the switch, Reduce Motion or the night itself changed while the page was open.
- `nightPhotos` are the timeline's `photos` (§9.5) for as long as the night can be played, with a drive or without one. A page that opens settled has the images up from them before the first tap (§9.2).
- `isPlaying` is true while the block isn't at rest: empty and waiting for the page or for storage, or filling.
- `canReplay` says whether a tap can play the night on this device at all. A page offers the tap only then.
- `replay()` plays from empty on a page at rest, whether the session played before or not. `finish()` puts the block at rest at once: a play ends in its end state, and one that was still waiting never starts and isn't marked as played. Each does nothing when there's nothing to do.
- A play keeps the numbers it began with. When they change under it (a live session gets a drink), the play is over and the page rests on the new numbers. A timed night's play ends too when its timeline would be another: a drink's time changes, the night is no longer timed (§8.4), or a photo on the night comes or goes (§9.1).

### 4.6 What a page does

- **One top, two pages.** `src/screens/DrinkingSession/SessionPageTop/` holds what a friend's page and your own share. `useSessionPageReplay` is everything in this section but the first point: arriving, the hook of §4.5, the touches and the scroll. `SessionPagePhotos` is the photo with the number on it, and `SessionPageNumber` the number under the name. A later step that changes the top changes it there, once. Each page keeps what is its own: its header, where the name stands, and where its photos come from.
- **One hook for each page instance.** A page that shows another session has to be another instance, so `SessionSummaryScreen` keys the friend's page by owner and session, and your own page by session, when the flag was on as the screen opened. A flag that arrives while a friend's page is open leaves that page the instance it is. It has drawn its night at rest, and the hook starts no play by itself on such a page, so it stays at rest and a tap on the number plays it. Your own page keeps the top it opened with (§1.1).
- **Arriving.** `useReadyAfterScreenTransition`, wired to `ScreenWrapper`'s `onEntryTransitionEnd`, is the navigator's word that the page is in. Your own page that opened with the flag off waits for no arrival: `useSessionPageReplay` gets `isOn: false` and starts no timer, so nothing is drawn again a second after it opened. It still reads the switch and the list of played sessions, which changes nothing it shows.
- **Touches.** While the night can be played, a view around the page's content looks at every touch as it begins (`onStartShouldSetResponderCapture`), calls `finish()` and takes none of them. On your own page that view holds the header with edit and the menu, the scroll view and Confirm, so a touch on any of them ends a play and then does what it would have done. The session menu and the photo viewer are outside it, as the viewer is on a friend's page. It does so from the page's first frame, so a touch while the page is still coming in settles it and no play starts behind whatever the touch opened. The scroll view calls `finish()` when a drag begins (`onScrollBeginDrag`) while `isPlaying`. In a browser, where a wheel or a key scrolls a page with no touch at all, it also listens to every scroll event for as long. On a phone it doesn't: a phone scrolls a page by itself while it comes in (insets, layout), and that must not end a play. A tap on the number calls `replay()`, unless that same touch has just put the block at rest.
- **On a photo** the number lies over the photo pager and takes no touches, so a swipe that begins on it still turns the page. A tap is the photo's, and opens the one that's shown, also when it's the touch that ended a play (§9.2). The photo tells by where it landed whether it was meant for the number. `getPressLocationY` (`src/libs/getPressLocationY`) says where, and a phone and a browser need different ways to it. A phone's touch has `locationY`, which on iOS and on Android is its place in the view it landed on, not in the view that handles the press. Here that is the photo's pressable or the image inside it, and the image fills the pressable, so either way it's the place in the photo. Anything put inside the pressable that doesn't fill it would break that. A browser's click has no `locationY`: it's the click's `clientY` less the top of the pressed element. A press with no place, such as a key press, opens the photo.
- **Your own photos.** A friend's photos come signed with the feed. Your own are records on the session, and their urls have to be asked for. `useOwnSessionPhotos` asks once and hands the answer to the photo section (`photoUrls` of `SessionPhotoGallery`), so the page makes one request for the top and the tiles together. Until it's answered, the top uses a url one of Home's cards got for the same photo, so a page opened from the feed has its photo from the first frame. A photo stays in the list for the top while its url may still come (the request is running and there's a connection) and leaves it once it can't, so the pager never draws an empty page: with no photo left the page has the top without one (§1.1). A card's url whose image won't load is dropped the same way, since only the page's own request replaces it. An image that won't load from the page's own url makes the hook ask again, once for each photo: the server signs a url without looking whether the file is there, so asking for as long as they fail would never end. When the fresh url fails too, or the request for it does, the photo leaves the list, and the viewer closes if it was open on the only one. A request for a fresh url that fails takes nothing else with it: the hook keeps the last urls that came for the same photos, so the other photos stay on top and the photo section keeps its tiles and shows no error. `useSessionPhotoUrls` itself gives up every url when a request fails, as it always did, and that is what the section shows with the flag off. The hook asks again when the connection is back, and a photo that was left out is then tried once more. A friend's page is different and was left as it is: its photos carry the urls the feed stored, so offline it shows a photo the device has in its image cache, and one it never loaded stays an empty block with the number on it. With the flag off the page asks for nothing and the photo section asks for itself, as it always did.
- **The photo's width** is the page's (`useSessionPageWidth`). On a phone that's the window, and in a browser too, where a wide window draws the app in a 480 frame and reports that width. Only a native screen wider than 800 opens the page in a side pane, and there the hook gives the pane's width. Your own page uses it. A friend's page still takes the window's width, as it did before this step, so on such a screen its photo is sized to the window. Nobody has seen either page on one.

### 4.7 Constants

`CONST.SESSION_REPLAY`: `PLAY_BASE` 400, `PLAY_PER_DRINK` 80, `PLAY_MAX` 1400, `GROW` 140 (all ms) and `PLAYED_LIMIT` 500. `PLAY_MAX` is also where the clock rests. The wait for storage is `CONST.SCREEN_TRANSITION_END_TIMEOUT`, 1,000 ms. The bar's height is the one it always had. A timed night's are in §8.5 and the photos' in §9.5.

## 5. What's decided and what isn't

Decided by Petr on 2026-12-28:

- Forward only. No rewind before the play.
- Photos step through the night (§9).
- Your own session page may take the friend's page's top and the replay. How the top sits on that page wasn't part of it: defaults 22 to 32.
- On a timed night friends may see whole hours: a clock in five-minute steps while it plays, and whole hours with the drinks between them on "The night", no time on a single drink (§8).

Decided by Petr on 2026-12-29:

- A photo with no time inside the night doesn't step. Asked "For step 4, what should photos with no known time do?", he picked "First settles in" over "Store taken_at first": the first photo settles in and the others wait in the pager. So no photo gets a `taken_at` field (§9.1).

Defaults nobody has confirmed:

1. The night plays on the number block the page already has, with nothing added for it.
2. The length of a play, the 140 ms landing with its ease-out, and the even pace.
3. The number shows every block that has started to land, and a count appears with its type's first block.
4. A night of one block and a blackout don't play.
5. Reduce Motion opens the page settled.
6. A tap on the number plays it again, and any other touch or a scroll ends it.
7. By itself only the first time on a device, then on a tap.
8. From every way into the page, not only from the feed.
9. The switch: its place, its wording, on by default, and kept on the device, so it doesn't follow to another phone.
10. The switch turned off stops the tap on the number too, not only the play that starts by itself.
11. The switch stays through a sign-out and the list of played sessions doesn't. The list is each user's own and holds 500.
12. A session counts as played when its play starts, not when it ends.
13. A friend's session that is still running plays like any other, and a drink that arrives during the play ends it.
14. On a photo, the part of it that plays the night on a tap is as high as the number block and as wide as the photo.
15. The bar is uncovered by one edge, and the number steps with a render for each block (§4.4).
16. The flag is off on internal installs too until the replay has been seen on a phone.
17. The bar is as high as it was.
18. A touch or a scroll before the play has begun settles the page, and that session stays unplayed: it plays the next time its page opens.
19. A page whose storage isn't read within 1,000 ms opens settled, and that session stays unplayed too.
20. During a play the drink counts keep their settled places and the words beside the number follow its width. Where a wider number on the way leaves the words no room before the first count, they aren't shown for those blocks (§2).
21. A block that has played keeps its drive for the life of the page (§4.4).
22. On your own page the standard header stays above the photo, with back, edit and the menu where they are, and the photo has no round back button. A friend's page runs the photo up under the status bar; doing that here would need edit and the menu drawn again on the photo.
23. The photo section stays below with its tiles, so photos show twice on a page that has them.
24. Your own page has no avatar row. The name and the day stay centred, above the number or under the photo.
25. The new top comes with the flag, not with the switch. The switch only stops the play.
26. A session that is still running, or a shared one, gets the top too, and plays by the same rules.
27. Right after you end or save a session and land on its page, it plays. A session whose page was opened while it was running has had its play by then (§3), and whether it should is open.
28. The number and the bar take the place of the three stats with nothing added. The row had the drinks as one total, and the number block has them by type, so the total isn't on the page as one figure any more.
29. Your own page keeps the top it opened with. A flag that arrives while it's open changes nothing until the page is opened again.
30. On your own page the count sits 16 from the photo's top.
31. With the replay on, a photo on top opens in the viewer whether the feed is on or not. The tiles below still follow the feed's flag.
32. A photo on top of your own page that won't load gets one fresh url. When that fails too it leaves the top until the page is opened again, or until the connection has been away and is back.
33. What makes a night timed: logged live, two groups by the recap's rule, at least 30 minutes from the first drink to the last, and at most 16 hours (§8.1).
34. The 45 ms floor between two blocks, and landing evenly from 29 blocks on: from 28 with a first or a last drink that has no block, and from 27 with both. A merged block lands at its first drink (§8.2).
35. The clock's five-minute steps, its being at each group when its block lands, and its standing only while the play runs (§8.2).
36. Times are told in 24 hours, as the app writes them everywhere: "21:35" on the clock and "20:00" on the line, not in the device's 12 or 24 hour form. They're told by the app's own `formatTime`, so they follow it if it ever changes (§8.2).
37. The section's name, "The night", its place right above the drinks, and that both pages get it. With the switch off or Reduce Motion it's there and stands still (§8.3, §8.6).
38. The line coloured by level in the owner's palette, one mark for a group with the count beside it, and groups too close to draw apart sharing a mark (§8.3).
39. Photo tiles on the line were left to step 4. They're built (defaults 50 to 53).
40. What a screen reader hears for the line: the hours and the drinks between them (§8.3).
41. The Czech wording: "Večer", "Od 20:00 do 02:00", "20:00 až 21:00: 2 drinky".
42. A flag that changes while a page is open adds no section to it and takes none away (§8.6).
43. A first drink before the first block's, or a last one after the last block's, is a moment of the rhythm: the bar waits for the night's first block, and the play gets to the last drink before it ends (§8.2).
44. Which photos step in: on a timed night only, the ones added from its first drink to its end, but never the first photo, which is there from the start whatever its time (§9.1).
45. The 220 ms fade, starting earlier for a photo near the end, so that it's whole when the play ends (§9.1).
46. The page rests on the last photo that came in. One that opens settled is on the first, and a tap on the number starts on the first again (§9.2).
47. A photo that hasn't loaded at its moment is left out of that play, also when it loads later in it (§9.2).
48. A touch during a play brings in every photo that has loaded, as it brings in every block, and the page rests on the last of them. A touch before the play has begun leaves the page on the first (§9.2).
49. The first photo starts 6% larger and settles over the whole play, easing out, the image alone, and only on a play where no photo steps in (§9.3).
50. The tiles: 28 square with rounded corners, in a row of their own over the line, each in the middle over its time. Tiles closer than their width overlap, the later one on top (§9.4).
51. The first photo has a tile too when it was added on the night (§9.4).
52. A tile comes in the way a drink's mark does, and a tap on one does nothing (§9.4).
53. What a screen reader hears of the tiles: how many photos there are, at the end of the line's label, and no time (§9.4).
54. The Czech wording: "1 fotografie", "2 fotografie", "5 fotografií".
55. A running night's line reaches its latest photo when that was added after the page opened. An ended night keeps its end (§9.1).
56. What is loaded, which costs data on a phone: where the night can be played on this device, every photo that steps in as soon as its page opens, also a page that opens settled, every photo up to the one after the photo a play rests on, and the full-size file for a tile (§9.2, §9.4).

## 6. The flag

`SESSION_REPLAY` in `CONST.FEATURES`, `false`, and deliberately not in `CONST.INTERNAL_BUILD_FEATURES`. With it off a friend's session page is the page it was, your own session page is too, with its row of three stats, and the switch isn't in Preferences. `contributingGuides/FEATURE_FLAGS.md` says how a flag is turned on for one environment.

## 7. Not built, not checked

Not built: nights had together.

As of 2026-12-28 nothing here has run on a phone. It has run in a browser: Chromium against a static build, with the flag forced on for that browser alone. Seen there: the arrival and its timing, the tap, a touch or a scroll during a play and before it, the second open, one drink, the switch, Reduce Motion, flag off, the tap on the number over a photo with a mouse and with a touch, storage read late, the counts keeping their places in every frame of a play, and the block at rest pixel for pixel the same with the flag off, after a play and opened settled. The rule for the room the words get (§4.4) was changed after those rounds. One more round ran on the merged commit, 393 and 320 wide, and passed: on a night of 16 drinks the words were away only at 10.5 and 11.5, for about 170 ms, and nothing overlapped. A page made narrower or wider after it loaded gave the words the same room as one loaded at that width. Not seen for that rule: a phone, Czech, whose words may be another width, and real speed.

Your own page ran in the same kind of browser on 2026-12-28, with sessions and photos faked in that browser alone. Seen there, flag on: the number and the bar where the row of stats stood, the photo on top under the header with the count and the dots, a lone photo without them, the arrival and the play, on the photo too, the tap on the number with a mouse and with a touch, the second open, one drink, a long night, Reduce Motion, a cold load of the page's address, light and dark, and a wide window. A touch during a play ended it and still did its job on the menu, edit, a photo tile and Confirm, and a wheel scroll ended it. The add tile opened the picker, and a tap on the photo opened the viewer. The page asked for its photos' urls once per open. Flag off: the row of three stats, with and without photos. Not seen in a browser: a running session, a shared one, the page right after a session is ended or saved, the switch turned off, a photo removed from the viewer, an upload, and a page with photos opened without a connection; unit tests are what's behind those.

Still to be seen, all of it on a phone: whether a play starts on arrival, the motion at real speed, the row during a play, a scroll that starts on the number, the tap on the number over a photo, Reduce Motion, an old Android phone with a long night, the words beside the number in Czech, and a crowded row: at 393 wide the words came within about 2 px of the first count at some numbers, so look at whether they sit too close. On your own page also: the photo under the header on a screen with a notch, the touches on edit, the menu, the tiles and Confirm during a play (tests only see that the page takes no touch, not that the control under it gets the press), the page right after ending a session, a running session opened from the feed and ended later, and a session with photos opened in flight mode.

Known: when a touch or a scroll settles the block, the bar is full a frame before the number reads its settled value, because the number takes a render (§4.4).

Known: a session's one play by itself can be used up while it's still running, on its own page opened from the feed (§3). The page you land on after ending it is then settled.

Known: on your own page the number block is drawn before the play may begin. If your session is on the device and your preferences aren't yet, it's drawn settled, with its counts and units that may read 0, and emptied when the preferences arrive and the play starts. That is full and then empty, for as long as the preferences take. They're nearly always there first, so it was left.

Known: on your own page a request for the urls that never answers leaves a photo's place standing grey, with the number on it, for as long as there's a connection. When an earlier request failed, adding or removing a photo asks again, so the photos come back to the top as grey places until that answer is in, and the photo section has no tiles until then. When the connection comes back, a photo that was left out because its fresh url failed too takes its place again at once, grey until the new answer is in. And after a request for a fresh url has failed, another photo that won't load leaves the top while its own fresh url is on its way, and comes back with it. If that request fails too, the photo stays off the top until the connection has been away and is back, a photo is added or removed, or the page is opened again.

Known: the photo section's viewer still asks for new urls once for each url that fails, not once for each photo. So for a photo whose file is gone it asks again and again while it's open on or next to that photo, with the flag on or off. The tiles themselves never ask again. Only the top is bounded (§4.6).

Known: with the flag off your own page is drawn again when the connection goes or comes back, which it wasn't before, because `useOwnSessionPhotos` listens to the network either way. It shows nothing different and sends nothing.

No timed night (§8) has run on a phone. The rhythm, the clock on a photo, the line and its marker ran in a browser with the photos below. Still to be seen: all of it at real speed on a phone, a long night on an old Android phone, and VoiceOver on the line.

The photos of §9 ran in a browser on 2026-12-29: headless Chromium, on a page of its own with the real photo top, the real line and the page's own hook, and with drawn pictures for photos. Not the whole session page, and not signed in. Seen there, frame by frame: each photo fading in and staying, the count, the dots and the tiles in step, the pager sent ahead in the first frame under the cover, and no other picture or empty frame in between when the cover goes. A tap during a play opened the photo it rested on, and a swipe went on to the next one. A photo that loaded late stayed out, also afterwards. With the first photo's file missing none stepped in. The first photo settled in on a plain night, a tap on the number started again on the first, Reduce Motion opened on the first with the tiles there, and each file was downloaded once. The tiles were seen in light and dark, overlapping, and in Czech at 320 wide.

Still to be seen on a phone: the fade at real speed over a real photo, that nothing jumps or flashes when the cover goes at the end of a play, a tap and a swipe on the photo in the middle of a play and right as it ends, a photo that loads slowly, the first photo settling in, an old Android phone with many photos on a night, and VoiceOver on the line with its photos. Photos added or removed on your own page during a play have run in unit tests only, and so have two things that came after the browser: a running night reaching a photo added while the page is open (§9.1), and the first tap on a page that opened settled with its images up (§9.2).

Known: in a browser a sideways wheel over the photo during a play isn't a touch, so it doesn't end the play, and the pager goes back to where the play sends it until the play rests (§9.2).

Known: when the first photo's image never loads, no photo steps in on that page, since the first is what covers the pager (§9.2). The play goes on without them.

Known: when a touch ends a play within a few frames of a photo loading, the pager may not have got to that photo yet. The photo stays in view, a tap opens it, and the pager moves once the finger is up. A swipe in that moment starts from where the pager is. In a browser, which says nothing when a drag begins, such a swipe can also be sent back to the photo the play rests on.

Known: until the list of played sessions is read, the first photo of a play where no photo steps in stands 6% larger beside the empty number block. If the session turns out to have been played, it goes to its size at once, in the same moment the block fills.

Known: a photo's `added_at` is when the server got it. One taken in the night and uploaded after the session ended, as from a phone that was offline, is off the night: it has no tile and doesn't step in.

Known: on a timed night whose duration isn't known (a running session past its time), the clock takes a line of its own beside the number during a play, where there's no duration for it to stand in for, and the words sit a little higher for as long.

Known: a timed night that lies wholly in the hour told twice the night the clocks go back (drinks at 02:05 and 02:40 summer time, the session ended at 02:50) is heard as "From 02:00 to 02:00. 02:00 to 02:00: 2 drinks". Its line names "02:00" once, at its start. It's rare enough to leave.

## 8. Timed nights

A session that was logged live, with its drinks spread over the evening, plays in the night's own rhythm, shows a clock while it plays, and has a section "The night" on its page. Every other session is a plain night and stays as §1 to §4 have it.

**Petr's decision of 2026-12-28: friends may see whole hours.** Asked "May friends see the hours of your night on its page (whole hours, no time per drink)?", he answered "Yes, whole hours", having had it explained first: the clock runs from the first drink's time to the last in five-minute steps during the replay, and "The night" shows whole hours with the drinks between them, with no time on a single drink. A friend's page showed no clock time before.

### 8.1 Which nights are timed

`getSessionNight` (`src/libs/SessionReplay/night.ts`) decides it, and nothing else does. A night is timed when all of these hold:

| Rule                                                                                                                                                                        | Why                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It was logged live (`type` is `live`) and has its start                                                                                                                     | One entered afterwards has a date and no real times. A session without a type is taken as entered afterwards, as elsewhere in the app                   |
| From its first drink to its last is at least 30 minutes                                                                                                                     | Under that there's no rhythm to play, only a round                                                                                                      |
| Its drinks are at least two groups by the recap's rule: drinks within 10 minutes of the first of their group are one (`getRecapGroups`, `CONST.MORNING_RECAP.GROUP_WINDOW`) | Drinks typed in at once are one group. With the rule above it always holds, since one group never spans more than 10 minutes, so it isn't checked apart |
| From its first drink to its last is at most 16 hours                                                                                                                        | A longer one is as a rule a forgotten session used again the next night, the recap's `MAX_SPAN`                                                         |

A night that can't be read as timed is a plain night: no drinks, a missing start, every drink at one time. Drinks out of order are read by their times (`getSessionEntries` sorts them). The line of the night ends at the session's end, at now for a session that's running, or at its latest photo when that is later (§9.1), and at the last drink for one that was never ended. A drink after the end moves the end to the drink.

| Night                                        | Timed                |
| -------------------------------------------- | -------------------- |
| 20:00 and 20:30, logged live                 | yes                  |
| 20:00 and 20:29, logged live                 | no, under 30 minutes |
| three drinks at 20:00, logged live           | no, at one time      |
| 20:00 and 21:00, entered afterwards          | no                   |
| 18:00 to 10:00 the next morning, logged live | no, over 16 hours    |

### 8.2 The rhythm and the clock

**The blocks land in proportion to their drinks' times** between the night's first drink and its last, so a quiet hour is a pause and a round is a burst (`getNightLands`, the prototype's `spread`). No two start under 45 ms apart (`MIN_GAP`): gaps that would be shorter are held at 45 ms and the longer ones give up the time, in proportion to their length. Where every gap is held, as for a round drunk at one time, the blocks land 45 ms apart and the burst stays a burst. Where 45 ms each doesn't fit, which is 29 blocks or more in the longest play, the blocks land evenly as in §2. The play's length is the one in §2, and nothing that draws the bar changes: the rhythm is only the `lands` of `getSessionReplayTimeline`.

A first drink before the first block's, or a last one after the last block's, has no block of its own: it counts 0 units, or it's the rest of a merged block's level. It's a moment of the rhythm all the same. The play starts at the first drink, so the bar stays empty until the night's first block, and it gets to the last drink by the time the last block would land, `GROW` before the end. Such a drink takes a gap of its own, so with one of them the blocks land evenly from 28 on, and with both from 27.

**A block lands at its drink's time** (`SessionNumbers.blockTimes`, which `getSessionNumbers` fills next to `blockDrinks`):

- A drink and a half are two blocks at one time, so they land 45 ms apart.
- A drink that counts 0 units has no block and no landing. Its count comes in with the next block, at that block's own time (§2).
- A block merged from neighbours past 48 drinks lands at the time of its first drink. Neighbours merge only when they have one colour, so a long night has a block for each level it reached, and each lands when the night got there.

**The clock** stands where the duration sits in the number block while a timed night plays. It's the night's time on the play's one clock (`getSessionReplayClock`): at the first drink when the play begins, at each group's first drink when the play gets there (when that drink's block starts to land, for a drink that has one), at an even pace in between, and at the last drink from then until the play rests. So a round holds it while its blocks land, and the marker on the line (§8.3) is at each mark when the mark comes in. It shows that time down to five minutes (`CLOCK_STEP`), in the session's timezone and in 24 hours, as the app writes every time of day: "21:35". The line's hours are told the same way, "20:00", with the same formatter (`clockText.ts`), which is the app's own `formatTime`: if the app ever tells times another way, the clock and the line follow. It gives way to the duration when the play rests. It's in the seen words only (§4.4), so the row at rest is unchanged.

The clock moves on many more times than blocks land, about 60 steps in a long night's play, so it isn't part of the row's frame. `SessionReplayClock` draws it: it works the step out on the UI thread (`getSessionReplayClockStep`) and has itself drawn again when the step changes. Only the words beside the number are drawn again then; the row still is only when a block lands (§4.4).

The clock is in the seen words, so it gives way with them (default 20): where a wider number on the way leaves the words no room before the first count, the clock isn't shown for those blocks either. It may be wider than the duration it stands for ("21:35" where the row at rest says "45m"), so on a crowded row it can give way where the duration wouldn't. The unseen copy that holds the row's place keeps the duration, so the counts never move for it.

### 8.3 "The night"

A section above the drinks on the page of a timed night, on a friend's page and on your own (`SessionNightSection`, `src/components/SessionNight/`):

- Whole hours along a line, from the one at or before the first drink to the one at or after the night's end, in the session's timezone. Each hour has a tick, and a label where the labels have room ("20:00"). A long night labels every second, third or fourth hour. The night the clocks go back has one hour twice: both have a tick, and only the first has its label.
- The drinks stand at their times: a group of the recap's rule is one mark at its first drink, with its first drink's icon and, for more than one drink, the count beside it. Groups too close to draw apart share the mark of the first of them, which counts all their drinks.
- The line has the colours of the levels the night reached, in the owner's palette: each block's colour from its drink's time to the next level's, the last one to the night's end, each with the outline a block of the bar has.
- No time is written on a single drink.

During a play a marker runs along the line at the night's time, the line's colours are uncovered up to it, and each mark comes in as the marker passes it, growing in over 140 ms as a block does. The play gets to every drink by `GROW` before its end, so every mark has come in whole when it ends; a mark it got to later all the same would start growing then. Afterwards the section stays and the marker doesn't. With Reduce Motion, or when nothing plays, it's simply there. All of it is drawn from the play's one clock, through the timeline's `night` (`nightLineFrame.ts`): no second clock and no timer of its own. It takes the page's `drive`, the one the number block has.

A screen reader hears the line as one picture: the whole hours it runs between, then how many drinks there were between each two whole hours, for the hours that had any. "From 20:00 to 02:00. 20:00 to 21:00: 2 drinks. 23:00 to 00:00: 3 drinks". A group counts in the hour of its first drink, where its mark stands. The hour told twice the night the clocks go back is said as one where the line runs past it: "02:00 to 03:00". A line that is only that hour is the exception (§7).

The photos added on the night stand over the line (§9.4).

### 8.4 What the contract gains

All of it optional. A plain night has none of it, and draws and plays as before.

```ts
type SessionNumbers = {
  // ...as in §4.2
  blockTimes?: number[]; // when each block's (first) drink was had, one per block
};

type SessionReplayNight = {
  timezone: string; // the session's, which the clock tells its times in
  from: number; // the first drink
  to: number; // the last drink
  toAt: number; // when the play gets to the last drink
  groups: Array<{ts: number; at: number}>; // each group's first drink, and when the play gets there
};

type SessionReplayTimeline = {
  // ...as in §4.2
  night?: SessionReplayNight;
};

getSessionNight(session, numbers, {ownerID, now, photoTimes?}): SessionNight | undefined; // photoTimes: a running night reaches the latest (§9.1)
getNightReplayTimeline(numbers, night): SessionReplayTimeline | undefined; // the lands and `night`
getSessionReplayClock(time, timeline): number | undefined; // a worklet; undefined at rest and on a plain night
getSessionReplayClockStep(time, timeline): number | undefined; // a worklet: the same, down to CLOCK_STEP
formatNightTime(ts, timezone): string | undefined; // "21:35", the app's formatTime
```

- A group's `at` is read off the blocks' times and landings, between the two around it (`getPlayMoment`), so a group of drinks that count 0 units lands in proportion between its neighbours.
- A first drink before the first block's and a last one after the last block's are moments of the rhythm of their own (§8.2), so the play's `night.groups` start at 0 and end by `GROW` before its end, and `toAt` is the last drink's moment.
- The frame is the one of §4.3, with no clock in it, and `isSameSessionReplayFrame` is unchanged: the row is drawn again only when a block lands. The clock is drawn by `SessionReplayClock`, by itself.
- `useSessionReplay` ends a play when the timeline it began with and the one the numbers and the night make now differ (`isEqual`), as well as when the numbers draw another block. So a drink's new time, a timezone, or a night that is no longer timed end it, and the clock and the marker don't finish on the old night while "The night" shows the new one.
- The page works the night out once with its numbers, passes it to `useSessionReplay` for the timeline, and gives the section the same `drive` as the number block.

### 8.5 Constants

`CONST.SESSION_REPLAY`: `TIMED_MIN_SPAN` 30 minutes, `TIMED_MAX_SPAN` 16 hours, `MIN_GAP` 45 ms and `CLOCK_STEP` 5 minutes. The line's sizes are `sessionNight*` in `src/styles/variables.ts`.

### 8.6 On the pages

Both pages get it through their shared top. `useSessionPageReplay` takes the session and the moment the page worked its numbers out at, works the night out with `getSessionNight`, hands it to `useSessionReplay` and gives it back to the page as `night`. The page puts `SessionNightSection` right above its drinks when there is one, with the number block's `drive`: on a friend's page between the top and the drinks, on your own after the photos and the people you were with. The number block shows the clock from the drive, on a photo and under the name alike.

A night is worked out only when the replay was on as the page opened, as your own page's top is: a flag that changes while a page is open adds no section to it and takes none away. With the flag off, or on a plain night, `night` is `undefined` and both pages are as §1 to §4 have them. With the switch off, or with Reduce Motion, the section is there and stands still, since nothing plays.

## 9. Photos

Photos added while a night was on step in on the top of its page when the play gets to their time, and stand as small tiles on "The night". On every other play the first photo settles in. With Reduce Motion, with the switch off, or when nothing plays, the page opens on the first photo as before, nothing zooms, and the tiles are simply there. With the flag off, on a page without photos and on the line of a night with none, nothing is different.

### 9.1 Which photos, and when

A photo has one time, `added_at`. That's when the server got it, not when it was taken, and for a photo added during the session the two are close enough. One picked from the library the next day has no time on the night, nor has one that was uploaded only after the session ended, and by Petr's answer of 2026-12-29 (§5) it doesn't step and no other time is stored for it.

A photo is **on the night** when the night is timed (§8.1) and its `added_at` lies from the first drink to the night's end as the line has it, both included (`getNightPhotos`). The photos on the night are in the timeline (`photos`), each with its moment, and each has a tile (§9.4). All of them but the page's first photo **step in** (`steps`). The first is there from the start, whatever its time, because it's the one the card showed.

| Photo, on a night from 20:05 to a last drink at 01:05, ended 01:10 | On the night | Steps in |
| ------------------------------------------------------------------ | ------------ | -------- |
| The page's first, added at 20:15                                   | yes          | no       |
| The page's first, added at 19:00                                   | no           | no       |
| A later one, added at 20:05 or at 01:10                            | yes          | yes      |
| A later one, added at 20:04, at 01:11 or the next day              | no           | no       |

**A photo's moment is when the marker on the line gets to its time.** It's read off the points the clock runs between, each group's first drink and the last drink (`getPlayMoment` over `night.groups` and `toAt`, §8.2). It isn't read off the blocks: the blocks of a round land one after another while the clock is already on its way to the next group, so a photo from right after a round would come in behind the marker. A photo added after the last drink has the last drink's moment. Two of one minute have one moment, and come in together with the later one on top.

A photo fades in over 220 ms (`PHOTO_FADE`) from its moment. Near the end the fade starts early enough to be whole when the play ends (`getReplayPhotoFadeStart`).

**A running night reaches its latest photo.** The page works its night out with the "now" it opened with, and a photo added while it's open is later than that. A photo's time is also the server's, so a phone whose clock is behind sees even a fresh one as later than now. So while a session is live, the night's end is now or the time of its latest photo, whichever is later, and the line grows to it as it does for a late drink (`getSessionNight`'s `photoTimes`). It's still at most 16 hours after the first drink. An ended session keeps its end.

The photos are the ones on the top, and that list can change while the page is open: a photo is added to a running session, one is removed, or one leaves the top because its url won't come (§4.6). When that adds or takes a photo on the night, the timeline is another and the play is over (§4.5), and the page rests. The same goes when the page's first photo becomes another one that's on the night, because the first doesn't step in. A new url for a photo that's there changes nothing, and neither does a photo off the night that isn't the first.

### 9.2 Stepping in

While a play is on, its photos **cover the pager** (`SessionPagePhotoSteps`): the first photo at the bottom, whole, and over it the ones that step in, in their order, each as opaque as the clock says (`getReplayPhotoOpacity`). They lie under the shade and the number and take no touches.

Under them the pager is **sent ahead**, once the play has begun, to the photo the play is going to rest on (`getReplayRestPhoto`): the last one that is in, or that has loaded and is still to come. It moves with no animation, and none of it can be seen. When the play rests the cover goes, and what was under it is the same photo in the pager's own place. So:

- **Nothing flickers.** The cover and the pager draw the same file at the same place and size, and the cover goes only once the pager stands there.
- **No view is replaced.** The cover is there for as long as the night can be played, before a play and after it too, unseen by opacity.
- **No touch is lost.** Any touch on the page ends a play as it begins (§4.6), so no finger is ever on the pager while it's being sent. The touch that ends a play has the right photo under it: a tap opens it, and a swipe goes on from it. If the pager isn't there yet, the cover stays, and the pager waits until the finger is up. On a phone a drag takes the pager at once. A browser has no event for it (§7).

**A photo joins only if it has loaded when its moment comes.** Loaded means the image over the pager, the pager's own, and the first photo's over the pager, which is the ground the others need. An image says so on the JS thread and the moment is on the UI thread, so what has loaded is kept in a shared value, and the clock's side decides as the moment passes (`getReplayPhotoJoins`). The answer holds for the rest of that play: a photo that loads later stays out of it. Nothing waits and there's no timer.

A play that is cut short ends in its end state (§4.5), so every photo that has loaded is in then. One that is put at rest before it begins has none in it and rests on the first photo.

The count in the corner and the dots follow the photo that's shown, from when it's half in (`getReplayShownPhoto`), with a render for each.

**The images are up before the play.** The cover and the pager's images of the photos that step in are there from when the page opens, unseen, whenever the night can be played (`nightPhotos`, §4.5). That includes a page that opens settled, which has no drive yet: its first play is a tap, the clock starts at once, and a photo from the start of the night would otherwise not have loaded by its moment.

**What it loads.** On such a page, the file of every photo that steps in is asked for when the page opens. Where the night can't be played it's the first two, and the next one as somebody swipes. Sending the pager ahead counts as getting near the photos on the way, as a swipe there does. So once a play has begun, every photo up to the one after the photo it's going to rest on loads too, also the ones off the night, and the next one is ready for a swipe at rest. A photo on the night is drawn three times (over the pager, in it and as a tile) from one cache entry, so it's downloaded once. The tiles ask for their photos' files on every page of a timed night (§9.4), so a page that opens settled asks for nothing more than they do.

### 9.3 The first photo settling in

On a play where no photo steps in (a plain night, a single photo, or photos that aren't on the night), the first photo starts 6% larger (`ZOOM`) and comes to its size over the whole play, easing out (`getReplayPhotoZoom`). Only the image moves, inside the photo's own edges, and not the shade or the number. The other photos wait in the pager. When a photo steps in, nothing zooms. A play begins on the first photo, so a tap on the number brings the pager back to it.

### 9.4 Tiles on "The night"

Each photo on the night stands over the line at its time, as a square of 28 with rounded corners, in a row of its own above the drinks' marks. Unlike the drinks they aren't grouped: tiles closer than their width overlap, the later one on top, each with a ring in the card's colour that keeps them apart. The first photo has one too when it's on the night: it doesn't step in, but it was added then like the others. No time is written on a tile.

During a play a tile comes in as the marker passes it, growing in over 140 ms as a mark does (`getNightTileGrowth`). At rest they're all there, also one whose photo was left out of the play. They take no touches. A screen reader hears how many there are at the end of the line's label: "From 20:00 to 02:00. 20:00 to 21:00: 2 drinks. 3 photos".

A line with no photo on its night is the view it was, with no row over it.

### 9.5 What the contract gains

```ts
type SessionReplayPhoto = {
  id: string;
  at: number; // when the play gets to it, in ms into the play
  steps: boolean; // false for the page's first photo
};

type SessionReplayTimeline = {
  // ...as in §4.2 and §8.4
  photos?: SessionReplayPhoto[]; // only when some photo is on the night
};

getNightReplayTimeline(numbers, night, photos?): SessionReplayTimeline | undefined; // photos: {id, ts}[], in the page's order

// src/libs/SessionReplay/photos.ts, all worklets
hasReplayPhotoSteps(timeline): boolean;
getReplayPhotoFadeStart(photo, timeline): number;
getReplayPhotoJoins(time, previous, timeline, loaded, joins): ReplayPhotoJoins; // which photos are in this play
getReplayPhotoOpacity(time, photo, timeline, joined): number;
getReplayShownPhoto(time, timeline, joins): string | undefined; // undefined is the first photo
getReplayRestPhoto(time, timeline, loaded, joins): string | undefined;
getReplayPhotoZoom(time, timeline): number;
```

- The timeline has only what is known when a play is worked out. Which photos had loaded in time is not in it, since it differs from play to play.
- `useSessionPageReplay` takes the photos on the top (`photos`), hands their ids and times on, and gives `nightPhotos` back for `SessionPagePhotos`. `useSessionPagePhotoSteps` is the pager's side of §9.2.
- `CONST.SESSION_REPLAY`: `PHOTO_FADE` 220 ms and `ZOOM` 0.06. The tiles' sizes are `sessionNightTile*` in `src/styles/variables.ts`.
