# Session replay

A tap on a friend's session in Home's feed opens its page, and the night plays once on the page's own number block: the bar under the number fills block by block, the units count up and the drink counts follow. Nothing is added to the page for it.

Two things are Petr's decisions of 2026-12-28. The motion is **forward only**: the page arrives empty and fills, and a rewind before it was turned down. And **photos step through the night**, which is a later step and isn't built. Everything else in this file is a default nobody has confirmed yet, listed in §5.

Flag: `SESSION_REPLAY`, off in every build, internal ones included (§6). It has no server half.

This is the first of four steps. It plays every night at an even pace, on a friend's session page only. The later steps (your own session page, nights with real times, photos) build on the contract in §4.

## 1. What the user gets

1. A friend's session page whose night can play arrives with the number at 0, the bar empty and the drink counts hidden. The rest of the page is there as it is today: the name, the photo, the list of drinks.
2. Once the page is in and has its data, the blocks land from the left, in the order and the colours the bar already has. The number shows the units of every block that has started to land. A drink type's count appears with its first block and goes up with each.
3. Then it rests and nothing moves again. The end of a play is the page as it is today.
4. A tap on the number of a page at rest plays the night again, from empty.
5. Any other touch, or a scroll, during a play ends it at once in its end state. The touch still does what it would have done: a button is pressed, the page scrolls, back closes the page.
6. It plays by itself the first time a session is opened on a device, from every way into the page. After that the page opens settled and only the tap plays it.
7. A switch in Settings, Preferences: "Replay sessions when I open them", on until somebody turns it off.

The page never waits for the replay and never plays on its loading spinner. Two units and twenty get the same motion. There's no effect at the end, no sound and no haptics.

A screen reader gets nothing new. The number block is hidden from it as before, and the page's label says the settled numbers.

## 2. How a play goes

- **Length.** 400 ms plus 80 ms for each block of the bar, 1,400 ms at most. Three blocks take 640 ms, eight take 1,040 ms, thirteen or more take 1,400 ms.
- **Pace.** Even. Block `i` of `n` starts to land at `i / (n - 1) * (duration - 140)` ms, so the first starts with the play and the last has landed when it ends.
- **A block landing.** It's uncovered from its left edge over 140 ms, easing out.
- **A block** is a block of the bar as it's drawn at rest. A drink is one, a half drink is a shorter one, and a night past 48 drinks plays its merged blocks. A drink that counts 0 units has no block, and its count comes in with the next block, or with the last.
- **The number** on the way is the units landed so far, rounded to two decimals like the session's own. The last step is the session's own number and counts to the digit.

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

A session is marked when its play starts, whoever started it, so a play that a touch cut short doesn't come back by itself. A session that falls off the end of the list would play once more.

Both values are read from storage, and storage can answer late. Until it has, the switch counts as on and the session as not played, and the block stays empty. So a full bar is never drawn and then emptied. The price is that a session played before shows an empty block for the moment before storage answers, and plays again if the page is in before storage has answered at all. Once a block has been drawn at rest it never starts by itself, so a flag that arrives late can't empty it either.

## 4. The contract for the later steps

### 4.1 One clock

`time`, a Reanimated shared value: milliseconds since the play began.

- It runs evenly on the UI thread from 0 to `timeline.duration`. Easing belongs to what is drawn from it.
- It stands at 0 while the page is arriving or loading. That's the empty frame.
- Everything a play moves is drawn from this one value. No piece keeps a timer or an animation of its own. A later step adds things that read the clock, never a second clock.

### 4.2 One timeline

Plain data, worked out once for a play on the JS thread and readable inside a worklet. `src/libs/SessionReplay/index.ts`.

```ts
type SessionReplayStep = {
  at: number; // ms into the play at which this block starts to land
  units: number; // the number shown from then on
  counts: number[]; // the drink counts shown from then on, in the order of numbers.drinkCounts; 0 means hidden
};

type SessionReplayTimeline = {
  duration: number;
  steps: SessionReplayStep[]; // one for each block of numbers.drinkBlocks, in their order
};

getSessionReplayTimeline(numbers: SessionNumbers, lands?: number[]): SessionReplayTimeline | undefined;
```

- `undefined` means nothing plays: fewer than two blocks, or a blackout.
- Every "when" is in `at`. Nothing that draws works a time out from an index. Without `lands` the pace is even (§2). A step with its own rhythm passes `lands`, one moment for each block, and changes nothing that draws. A list of another length is ignored.
- The last step is the settled block exactly: its `units` is `numbers.units` and its `counts` are those of `numbers.drinkCounts`.
- `SessionNumbers` has an optional `blockDrinks`, the drinks each block stands for, because a block alone is units and a colour. `getSessionNumbers` fills it, only the timeline reads it, and numbers without it play with every count whole from the start.
- A later step adds optional fields to the timeline.

### 4.3 A frame is a pure function

All four are worklets with no React in them, in the same file.

```ts
getSessionReplayFrame(time, timeline): {landed: number; units: number; counts: number[]};
getBlockGrowth(time, timeline, index): number; // 0 to 1, eased out over 140 ms from the block's `at`
getLandedCount(time, timeline): number; // the frame's `landed` alone
getRevealedShare(time, timeline, shares): number; // each block's share of the bar times its growth, added up
```

`landed` is how many blocks have started to land, and the number and the counts are those of the last one that has. A block has started once its `at` has passed, so at `time` 0 nothing has and the frame is empty. At `time >= duration` the frame is the settled block and every block is whole.

### 4.4 Drawing

```ts
type SessionReplayDrive = {
  time: SharedValue<number>;
  timeline: SessionReplayTimeline;
};
```

`SessionNumberBlock` and the bar under it (`SessionScale`) take an optional `replay?: SessionReplayDrive`. Without it they draw what they always drew, with the same output and the same test ids, and pay nothing. The feed card, the photo viewer and the joined rows never pass it. With it they draw the frame at `time`. The last frame is the block at rest, so dropping the drive when a play ends changes nothing on screen.

- **The bar is uncovered by one edge.** The blocks are the ones drawn at rest and don't move. A window around them slides in from the left while they are held in place inside it, so the bar shows up to `getRevealedShare` of its width. That's two moving views however many blocks there are, moved by transforms with no layout, which is what an old phone with 48 blocks needs. The window needs the bar's width, measured once, and shows nothing until it has it. One difference from a view for each block: when blocks land faster than one takes to land (seven or more), what's seen is one front moving along the bar, not several blocks half grown.
- **The number and the counts step with a render.** Text can't be changed from the UI thread. `SessionReplayNumbers` watches the clock there and has the row drawn again each time a block starts to land, so a play costs at most one small render for each block. It keeps no clock of its own. This is the one piece of a play that isn't drawn on the UI thread.
- The words beside the number ("units", the duration) keep their settled wording during a play.

### 4.5 The page's side: one hook

```ts
useSessionReplay({sessionId, ownerID, numbers, isReady}): {
  drive: SessionReplayDrive | undefined;
  isPlaying: boolean;
  canReplay: boolean;
  replay: () => void;
  finish: () => void;
};
```

- It knows nothing about the page that calls it.
- It owns every reason not to play (§3) and both values on the device. A page reads the flag and the switch through it, never by itself.
- `isReady` is the page's word that the session and its owner's preferences are there and the page has arrived. The clock starts then.
- `drive` is there from the block's first frame when the session is going to play by itself, and gone at rest. `isPlaying` is true only while the clock runs.
- `canReplay` says whether a tap can play the night on this device at all. A page offers the tap only then.
- `replay()` plays from empty on a page at rest, whether the session played before or not. `finish()` ends a play in its end state at once. Each does nothing when there's nothing to do.
- A play keeps the numbers it began with. When they change under it (a live session gets a drink), the play is over and the page rests on the new numbers.

### 4.6 What a page does

- **One hook for each page instance.** A page that shows another session has to be another instance, so `SessionSummaryScreen` keys the friend's page by owner and session.
- **Arriving.** `useReadyAfterScreenTransition`, wired to `ScreenWrapper`'s `onEntryTransitionEnd`, is the navigator's word that the page is in.
- **Touches.** A view around the page's content looks at every touch as it begins (`onStartShouldSetResponderCapture`), calls `finish()` and takes none of them. The scroll view calls `finish()` on a scroll during a play, for a scroll that begins without a touch. A tap on the number calls `replay()`, unless that same touch has just ended a play.
- **On a photo** the number lies over the photo pager and takes no touches, so a swipe that begins on it still turns the page. A tap is the photo's, and the photo tells by where it landed whether it was meant for the number. A press with no place, such as a key press, opens the photo.

### 4.7 Constants

`CONST.SESSION_REPLAY`: `PLAY_BASE` 400, `PLAY_PER_DRINK` 80, `PLAY_MAX` 1400, `GROW` 140 (all ms) and `PLAYED_LIMIT` 500. The bar's height is the one it always had.

## 5. What's decided and what isn't

Decided by Petr on 2026-12-28:

- Forward only. No rewind before the play.
- Photos step through the night. Not built yet.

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

## 6. The flag

`SESSION_REPLAY` in `CONST.FEATURES`, `false`, and deliberately not in `CONST.INTERNAL_BUILD_FEATURES`. With it off a friend's session page is the page it was, and the switch isn't in Preferences. `contributingGuides/FEATURE_FLAGS.md` says how a flag is turned on for one environment.

## 7. Not built, not checked

Not built: nights played in their own rhythm with a clock, photos stepping in, your own session page, nights had together.

As of 2026-12-28 nothing here has run on a phone or in a browser. What stands behind it is unit tests: the timeline and the frames against the numbers in §2, the hook's reasons not to play, the block and the page with a clock moved by hand. How the motion looks at real speed, Reduce Motion on a device, and the tap on the number over a photo on iOS, Android and the web are all still to be seen.
