# Size and strength: step or type

How a drink's size and strength are set on the live session screen (`src/components/DrinkingSessionWindow`). The steppers are behind a bar there, see "The bar" in §1. The approach was picked on 2026-12-24 from a comparison of clickable prototypes. This describes it as built. §7 lists what is still open, and §8 is the same input in a logged drink's sheet.

## 1. What the person logging gets

1. Plus and minus move in even steps: 0.5% for beer and wine, 5% for shots.
2. Holding plus or minus keeps stepping.
3. The number between them is a field. Tapping it opens a number pad where the wheel was. The steppers and the Add button stay where they are.
4. A drink type starts from the serving of the user's latest drink of that type, also when that drink was in an earlier session.
5. Values typed before that aren't on the step list show on the pad as chips.

The design was judged on four tasks. A change here should keep these counts, which are with the bar open:

| Task                                | Steps                                     | Taps |
| ----------------------------------- | ----------------------------------------- | ---- |
| The usual beer                      | Add                                       | 1    |
| A 25% shot                          | wheel to Weak shot, plus on Strength, Add | 3    |
| A 4.4% beer                         | Strength field, 4, decimal, 4, Add        | 5    |
| Last week's 35% shot on a new night | wheel to Strong shot (it shows 35%), Add  | 2    |

With the bar closed, the first and the last are the same, and the other two take one tap more to open it. It then stays open.

### The bar

The steppers are behind a bar right above the Add button (`ServingDetailsBar`), because most drinks are logged at the serving on offer.

- Closed, it says the serving Add logs ("500 ml, 5%") with an arrow up. What gets logged is always on screen, also when the serving comes from an earlier night.
- A tap opens it upward into a card with the two steppers. The arrow then points down, and the bar leaves the serving to the steppers.
- It is closed until the user first opens it. After that it stays the way it was last left, in every session, on this device (`ONYXKEYS.IS_SERVING_DETAILS_EXPANDED`). It isn't sent to the server, it isn't in the settings, and it survives a sign-out.
- Closing it keeps the serving that was set. An open number pad closes with it, as with Done.
- Closed it is 44 high, which gives the wheel 30 more than when the steppers were always out. Open, the card is 94 high, 20 more than they are.
- The bar stays 44 high for a finger while it is open. The steppers' labels slide under its lower edge, beside the arrow, and it ends above their buttons.
- At 320 by 568 an open card leaves the wheel its middle row only. It still turns, and closing the bar brings the rows beside it back.
- A drink type without a serving has no bar.

What it doesn't touch:

- **Units.** An entry still counts `count × drinks_to_units[type]`. Size and strength reach SDU only.
- **What an entry stores.** `getServingOverrides` still leaves the type's default off the entry.
- **The other ways to log.** Home's quick add, the watch and the Live Activity log what they did before. With `FIRST_RUN_SETUP` on, Home's quick add logs the starting serving of §6.

The sheet of a logged drink (`DrinkSheet.tsx`) sets a serving with the same steppers and pad, see §8.

There is no feature flag. It's the screen of every schema 2 session, and a legacy one keeps the older screen.

## 2. Step lists

`CONST.DRINK_SERVING_STEPS`. Strength is written here in percent; the constant keeps fractions.

| Type          | Sizes (ml)                        | Strengths (%)                                                    |
| ------------- | --------------------------------- | ---------------------------------------------------------------- |
| `beer`        | 300, 330, 400, 500, 1000          | 0 to 15 in steps of 0.5                                          |
| `small_beer`  | 200, 250, 300, 330, 400           | 0 to 15 in steps of 0.5                                          |
| `wine`        | 100, 150, 200, 250, 500, 750      | 5 to 15 in steps of 0.5, then 16 to 22 in steps of 1             |
| `strong_shot` | 20, 30, 40, 50, 100               | 10 to 95 in steps of 5                                           |
| `weak_shot`   | 20, 30, 40, 50, 100               | 10 to 95 in steps of 5                                           |
| `cocktail`    | 100, 150, 200, 250, 300, 400, 500 | 0, 5, 8, 10, 12, 15, 20, 25, 30, 40                              |
| `other`       | 20, 40, 100, 200, 330, 500, 750   | 0, 2, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70 |

- Every strength equals `tenths / 1000`, where `tenths` is the percent times ten as an integer (4.5% is `45 / 1000`, which is `0.045`). `isSameServing` compares with `===`, and `4.5 / 100` is another double. A typed value follows the same rule.
- Every value in `CONST.DRINK_PRESETS` and `CONST.DRINK_DEFAULTS` is on these lists. A test holds that.
- A press leads to the next step past the current value (`getNextServingStep`), so a typed 4.4% goes to 4.5% on plus and 4% on minus.

A typed value may be 5 to 2000 ml and 0 to 96% (`CONST.DRINK_SERVING_LIMITS`). The API takes any size above 0 and any strength from 0 to 1.

The 0.5 step for beer and the size lists are proposals nobody has confirmed. They sit in one constant so they are cheap to change.

## 3. Hold to repeat

`useHoldToRepeat`, used by both buttons of a `ServingStepper`.

- A press moves one step, on release.
- A press held for 420 ms moves one step, then one more every 110 ms.
- It stops on release, when the finger leaves the button, when the list ends, when the drink type changes, and on unmount. The release after a hold adds no step.
- Every repeat calls the handler of the latest render, so it steps from the value on screen.
- A button that runs out of steps under a finger is disabled once the finger is off it. Disabled earlier, it wouldn't hear the release.
- A browser never reports the finger leaving, so `isPressOutside` works that out on web, with the 20 px of tolerance the phones have.

## 4. The value as a field

`ServingField`. Minus and plus are 44 by 44 with a gap of 4 to the field, which fills the rest and is 44 high. On a screen narrower than 358 that would leave the field less than 52, so the buttons are 36 wide there, with a gap of 2.

| State                    | Look                                                                             |
| ------------------------ | -------------------------------------------------------------------------------- |
| At rest                  | border 1.5 `theme.border`, no fill                                               |
| Its pad is open          | border 2 `theme.success`, fill `theme.success` at 8%                             |
| Value not yet typed over | a highlight behind the number (`theme.success` at 32%): the next key replaces it |
| Value being typed        | the typed text, a blinking caret, the unit                                       |
| Empty or out of range    | border and text `theme.danger`                                                   |

At 375 wide the field is about 60 wide, and the text has to fit on one line. It takes the largest size up to `variables.fontSizeLarge` that fits, worked out from the widths of the characters so it never shows at one size and jumps to another. The caret takes the place of the space before the unit, so typing doesn't make the text wider.

## 5. The number pad

`ServingPad`. A card over the wheel, 10 above the steppers and 8 in from the screen's edges, as tall as its content. It covers the top 10 of the open bar and leaves its arrow in reach. On a short screen the wheel is lower than that, so the card also covers the last drink above it. Nothing else on the screen moves, and what the card doesn't cover can still be tapped.

**Where it is rendered matters.** Android gives no touches to what is drawn outside of its parent's bounds, so the pad is not a child of the add panel. It is a sibling, placed in the Add tab, whose bounds include the strip.

**It stays under the top of that tab, down to a tab about 424 high.** The session's tabs are above it, and so is the end of what Android gives touches to. Where the whole pad doesn't fit, the "Typed before" row is left out first. If that isn't enough, the keys get lower than their 44, down to 40 (`getServingPadLayout`). At 360 by 640 all of it fits, over the units row. At 320 by 568 the row is left out. A tab lower than 424 (a very short web window, Android's split screen) is less than the smallest pad needs, and there it can reach over the top. That is accepted.

### Rules

- Tapping a field opens the pad for it, tapping it again closes it, and tapping the other field moves the pad there.
- On opening, the value is selected: the first digit replaces it, and delete empties the field.
- Size takes whole numbers of at most four digits, and the decimal key is disabled.
- Strength takes at most two digits before the decimal mark and one after it. The mark on an empty field gives "0.". A lone leading 0 is replaced by the next digit.
- The decimal mark is the one the language uses in `liveSessionScreen.servingStrength`. Czech prints "4.5 %" with a dot today, so its key shows a dot and is called "Desetinná tečka". Should that string change to a comma, the key follows, and a test asks for the label to change with it.
- Every key applies at once: what Add would log is always what is on screen.
- While the field is empty or out of range, Add and Round are disabled. Out of range, the header shows the range in place of the word "Size" or "Strength". An empty field keeps the word.
- "Done" closes the pad. An empty or out-of-range value goes back to what it was when the pad opened.
- Add and Round log the drink and close the pad.
- Plus and minus work while the pad is open. They step from the current value, or from the one the pad opened on when what is typed is no value. The result is selected again.
- A "Typed before" chip sets its value and leaves the pad open.
- The pad closes when the Add tab is left, when the screen loses focus, when the bar is closed, when a drink's sheet or the sheet of every drink opens, when the wheel is turned to another drink, and on Android back.
- On web the keyboard types too: digits, the point or comma, Backspace, Enter for Done, Escape to close. Keys typed into a text field, or into a dialog the pad isn't in, are left alone.
- A drink that arrives from the watch or another device while the pad is open changes neither the value nor the drink on the wheel.
- Opening and closing the pad without changing the serving leaves no trace. The type goes on following the session: an edit of its latest drink, or an earlier session that arrives late, still reaches the Add button.
- Closing it also lets go of the wheel, which goes back to following the session's latest drink unless the user had turned it. Adding a drink pins the wheel to that drink, with or without the pad.

The rules are pure functions and a reducer in `@libs/ServingInput`, tested without rendering.

## 6. Across nights, and "Typed before"

Both come from the sessions the app already holds (`useCurrentUserDrinkingSessions`), through `@libs/ServingHistory`. There is no new storage.

**Starting serving**, in this order:

1. the latest drink of that type in this session,
2. the user's latest own drink of that type in any other session, by drink time,
3. with `FIRST_RUN_SETUP` on, their usual serving (`docs/onboarding.md` §4.3),
4. the type's default.

An entry that names no serving reads as the default. So a quick add that logs the default also resets what the type starts from: the watch's, and Home's unless `FIRST_RUN_SETUP` is on. Inside one session it always worked that way.

**Typed before**: for a drink type and a dimension, the distinct values among the user's own drinks of that type that aren't on its step list, newest first, at most three, without the value on screen. Tonight's drinks count too.

- The starting serving reads every session the app holds, however old. A drink had every few months is the one whose serving is worth keeping.
- "Typed before" reads the 30 most recent sessions besides the one on screen, as many as the wheel's order does (`SESSION_WINDOW`).
- The sessions are walked once per change of the session list.
- In a shared session, drinks logged for other people are left out.

## 7. Open, for the owner

- Should units follow the serving?
- Beer in steps of 0.5 (built) or 0.1?
- The size lists.
- What Home's quick add and the watch should log once a type keeps a serving. Home's follows §6 behind `FIRST_RUN_SETUP`; the watch still logs the default.
- Which wins when both exist: the latest drink's serving, or the "usual serving" from onboarding? Built as this session, earlier sessions, usual, default (`docs/onboarding.md` §8).

## 8. The logged drink's sheet

`DrinkSheet.tsx`. The owner hasn't confirmed this look.

**The row** (`DrinkServingRow`) always has five slots: the type's four presets, which apply as they are tapped, and a last one for anything else. That one says "Custom" over "ml · %". When the drink is on none of the presets it shows the drink's own serving, selected. A tap on it opens the editor either way. A drink type without a serving has no last slot.

**The editor** (`DrinkServingEditor`) takes the place of everything in the sheet but the title row: the two steppers, the pad under them, "Cancel" and "Save". It opens with the pad on the strength, selected, because strength is what the presets miss most often. The steps, limits, typing rules and hold to repeat are the ones above: `useServingDraft` runs the same reducer. The differences come from the drink being logged already:

- Nothing changes until "Save", which writes once, with both the size and the strength. A draft that ends on the serving the editor opened on writes nothing, also when the drink was changed elsewhere in the meantime. A draft equal to the serving the drink has by then writes nothing either.
- "Save" is disabled while the field is empty or out of range.
- "Cancel" writes nothing. The close button and a tap outside close the sheet and drop the draft. A sheet that is opened again starts on its chips.
- Android back and Escape go back one level at a time: the pad, the editor, the sheet.
- A change to the drink from another device doesn't touch the draft, and saving a changed draft goes over it. When the drink is removed, the editor goes with it. It never passes to another drink of the same round.
- "Typed before" is worked out once, when the editor opens, for the size and for the strength, without the values the drink has then. The sheet stands on the bottom of the screen, so a row that came or went while stepping or typing would move the steppers by 48 under the finger.
- Where only one of the two has such values, the other field keeps the row's place, blank: no label and no chip. So going from "Size" to "Strength" moves nothing either, and only opening and closing the pad changes the sheet's height. With no values for either, no place is kept. The owner chose this on 2026-12-24. On the Add tab the pad floats and grows upward, so nothing is kept there.

| Task                                  | Taps in the sheet                     | Count |
| ------------------------------------- | ------------------------------------- | ----- |
| A logged 500 ml, 5% beer becomes 4.4% | Custom, 4, decimal, 4, Save           | 5     |
| A logged 40% shot becomes 35%         | Custom, minus on Strength, Save       | 3     |
| A logged beer becomes 450 ml          | Custom, the Size field, 4, 5, 0, Save | 6     |

**The pad is in the flow of the sheet here**, 10 under the steppers, so it is inside its parent's bounds and Android gives it touches. The sheet is 516 high with the pad, and 564 with "Typed before" or its blank place. Where that doesn't fit, things give way in this order:

1. The sheet gets taller than its usual 88% of the window, up to the status bar (`getServingEditorMaxHeight`).
2. "Typed before" is left out (`getServingEditorPadLayout`).
3. The keys get lower than their 44, down to 40.

| Screen     | The sheet may have | It takes                          | Keys |
| ---------- | ------------------ | --------------------------------- | ---- |
| 360 by 640 | 608                | 564 with "Typed before"           | 44   |
| 320 by 568 | 536                | 516, with "Typed before" left out | 44   |

That is without a status bar, as in a browser. On a screen lower than about 530 the editor scrolls.
