# One-tap logging

The live session screen with a button for each drink type. A tap on a button logs that drink, now. There's nothing to pick first and nothing to confirm. It replaces the wheel, its serving bar and the Add button while the `ONE_TAP_LOGGING` flag is on.

## The flag

`ONE_TAP_LOGGING` is off in `CONST.FEATURES` and on in `CONST.INTERNAL_BUILD_FEATURES`: TestFlight and Play internal installs get the buttons, store installs keep the wheel. A remote override wins over both (`contributingGuides/FEATURE_FLAGS.md`). With the flag off, nothing on the screen changes.

It changes the Add tab of the capture screen (`src/components/DrinkingSessionWindow`), for a live session and for a past one that's being edited. The header, the other tabs, a drink's sheet and the sheet of every drink are the same either way.

## The screen

From the top:

1. The units, and at the right "All 5", the way into the sheet of every drink. It has the place of the drinks by type, which are on the buttons now. It's away while the session has no drinks. It also gives way to the messages that come up in the same spot: the offer to undo, the line after a round, a refusal at the units limit, and the note about a drink somebody else logged. While one of them is there the door isn't, and it's back once they're gone.
2. The units scale.
3. The Drinks line: a label, and the "Take back" pill.
4. The drink buttons (`OneTapPanel`).

The order of the buttons is the same for everybody and never changes: beer, wine, small beer, strong shot, cocktail, weak shot, other.

**Serving.** A drink is logged at the serving the wheel would offer (`getQuickAddServing`): the latest of that type tonight, else from an earlier night, else the usual one, else the type's default. The button names the serving only when it isn't the default, so a tap never logs something the screen doesn't say. To change it, open the drink from "All" and edit it there. The next one follows.

**Count.** The yellow pill beside the plus counts drinks, not entries: one logged as "How many: 3" is 3.

**Limit.** A button whose next drink wouldn't fit under the session's units limit is dimmed and ignores taps. A removed drink takes up its room until its undo is gone, if its removal is held back for that, as the add counts it too. Undo is held to the same limit: with no room left for the drink, it says so and brings nothing back. Two older undos don't check it, as before this screen: a round's drink removed from a past session, and "not mine" in a shared session.

**Quick taps.** Three quick taps log three drinks. Pressables ignore a press on phones until the one before has been dealt with, so the buttons use `shouldAllowRapidPresses`.

## Take back

The pill turns every plus into a minus (`useDrinkButtonsMode`). A tap then takes the latest drink of that type away, and types with no drink are dimmed. An entry that stands for several drinks loses one of them. The offer to undo is the one a swipe makes, and it puts back exactly the drink that went.

It ends on "Done", after 8 seconds without a tap, and when the buttons are left (another tab, another screen, or a sheet over them). A removal and an undo both start the 8 seconds over.

The second half of a double tap never does the opposite of the first. A pill ignores a press right after the mode changed, and the buttons ignore one right after the mode ended by itself.

## Rounds

When a round can be logged (the same rule as the wheel's Round button), a "Round" pill is left of "Take back". It makes the next tap on a drink a round for everyone, and then it's over. It can be called off, it ends after 8 quiet seconds, and it ends when there's nobody left to log one for. While one of the two pills is on, the other is away.

## Rows and tiles

There are two layouts with the same buttons: full-width rows (the default), and two columns of tiles with "Something else" under them. Settings > Preferences > Drink buttons changes between them while the flag is on. The choice is kept on the device (`ONYXKEYS.DRINK_BUTTONS_LAYOUT`) and survives signing out.

The buttons share the height there is. On screens up to 700 and up to 600 high they get smaller type and less space (`drinkButtonDensity.ts`).

## Left out

- Holding a button to pick a size.
- Home's quick add, the watch and the morning recap, which stay as they are.
- The old screen with a plus and a minus, for sessions without entries.
- Removing the wheel. Store installs still use it.
