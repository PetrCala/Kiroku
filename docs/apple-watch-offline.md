# Apple Watch without the phone

How the watch stays signed in and keeps every drink when the phone is away, off, or hasn't been opened. The screens are in `docs/apple-watch.md`; this page is about what sits under them.

Flag: `WATCH_STANDALONE`, off by default. It needs kiroku-api's `/v1/watch` routes.

## What a person notices

- Once the watch has been linked, it logs on its own, unless the watch app goes unused for 90 days. The link is renewed once a year, the next time the phone app is open.
- A tap counts at once, with or without a network. Drinks that haven't reached the server yet are kept through a closed app, a restart and a flat battery, and are sent in the order they were logged.
- What friends and the phone show is the same night: drinks logged on both devices end up in one session.
- Signing out on the phone signs the watch out and clears it, including drinks that weren't sent yet. The phone does the same with its own unsent changes.

## Signing in

The phone has the account; the watch never asks for a password.

1. The phone app sees a paired watch with Kiroku on it that isn't linked to this account. It asks the server for a link code and adds it to the context it already sends the watch. A code works once and lasts 30 days, so it doesn't matter when the watch picks it up.
2. The watch swaps the code for a credential of its own, which only works for logging, and keeps it in its Keychain.
3. The watch tells the phone it's linked, and the phone stops sending codes.

The credential's 90 days start again with use, up to a year after it was made. The watch says it isn't linked from day 300, so the phone hands over a new code in good time. The credential ends when a person signs out on the phone, when the account's password changes, or when the account is closed or disabled. A watch that lost its credential goes back to step 1 the next time the phone app is open; nothing logged in the meantime is lost, as long as it's the same account. That includes signing out and back in on the phone while the watch is away.

A login on the phone that ends by itself isn't a sign-out: the server refused its token, or Firebase ended it after a password change elsewhere. The watch then keeps the account, the session and the queue, and its own credential for as long as the server takes it. What's waiting goes out once somebody signs in to the same account again.

With the flag off, the watch uses the phone's sign-in token, as before. A token lasts an hour, and the watch needs the phone app to be opened for the next one.

### Context keys

Added to the payload in `src/libs/WatchBridge/types.ts`. A missing key means "leave it as it is".

| Key | Direction | Meaning |
| --- | --- | --- |
| `signedOut` | phone to watch | `true` beside `signedIn: false`, and only when a person signed out or closed the account. The watch clears the account, its session, its own credential and what wasn't sent. |
| `signedOutUid` | phone to watch | Beside `signedIn: false`: the account a person last signed out of, until somebody signs in to it again. For the watch that holds this account it means the same as `signedOut`, for any other it means nothing. It's there for a watch that was away while the phone went through another account's login. |
| `standalone` | phone to watch | The flag. `false` makes the watch give up its own credential and use the phone's token again. |
| `linkCode` | phone to watch | A code to swap. Only sent while the watch isn't linked. |
| `linkedUid` | watch to phone | The account the watch is linked to. Missing when it isn't. |
| `linkedWith` | watch to phone | A fingerprint of the code it used, so the phone knows which of its codes the watch is talking about. |

The phone says `signedIn: false` only once Firebase has loaded the stored user and there is none. Before that it says nothing. It sends its first credential only once it knows whether it has a live session, because a context without `ongoingSession` says that there is none.

`signedIn: false` alone means that the phone has no token to give: its login ended by itself. The watch drops the phone's token and keeps everything else, which is the account, the session on the screen, the queue and its own credential. On the phone's word, only `signedOut`, the watch's own account in `signedOutUid`, or a sign-in to another account clears those.

## Logging

`SessionSync` is what screens and intents use. It holds one `SessionSyncEngine` (in `ios/KirokuWatchCore`, tested without a watch).

- **Saved first, sent second.** `submit` writes the change to a file before it returns. When that fails (the disk is full), or the watch hasn't been unlocked since it started, the change stays in memory. It counts all the same and is saved with the next try. It's lost only if the app ends before that.
- **In order, one at a time.** A failed send blocks the ones behind it, so an edit never overtakes the drink it edits.
- **Once each.** Every op carries its `opId` as the `Idempotency-Key`. If the answer gets lost, the op is sent again with the same key and the server answers from its record.
- **Kept or dropped.** No network, no valid credential, a server error or "slow down" keep the op. Only a clear refusal in the API's own format drops it, and it's counted in `refusedCount`. Anything without the API's `jsonCode` (a Wi-Fi sign-in page, a proxy's error) is no answer, whatever its status says.
- **Tied to the account.** The file names the account. Another account signing in clears it.

It sends when something is logged, after each success, when the app becomes active, and with growing pauses (2 seconds up to a minute) while the app is open. When the wrist goes down with drinks waiting, it asks watchOS for a little more time and for a background refresh, which gets 10 seconds for everything it does. watchOS may give neither; the drinks then go out the next time the app is opened.

### The screens from before the rebuild

Until `WATCH_REBUILD` is on, the watch shows its older screens. They keep their own queue (`SessionOpOutbox`), with or without `WATCH_STANDALONE`:

- A drink counts and is kept whenever the watch knows whose it is, also after the phone's token has run out. Logging into a session and ending it need an account, not a valid token.
- Starting takes a credential that works: without one, the start screen makes way for "Open Kiroku on your phone".
- The same answers keep or drop an op. One for a session the server doesn't have is tried again for a minute, in case the phone's start is still on its way, and then dropped.
- The stored queue is the one in memory: a delivered op is gone from it at once.
- The queue goes out again when the app becomes active and when a good token arrives, not only when a timer fires.
- A discard takes the session's queued drinks with it only once the server has deleted the session.
- Signing out on the phone, or signing in to another account, empties the queue and takes the session off the screen.
- A queue saved by the version before this one doesn't say whose it is. The phone's token says when its account signed in there. What was logged since then is that account's and goes out complete. What was logged before goes out without its `start`, so it only reaches a session the account already has, and no session is made for it. Until there's a token to read this from, such a queue stays where it is.

What they don't do is read the live session from the server: while a session is on the screen, drinks logged on the phone don't show. `SessionSync` takes their queue over when the new screens start.

## Two devices, one night

Every drink has its own id, so two devices logging at once can't overwrite each other. The watch asks for the live session when it becomes active, when its queue empties, and once a minute while the app is open and a session is shown. It shows that session with its own unsent drinks laid over it.

| What happened | What the watch does |
| --- | --- |
| The phone logged a drink | It shows up in the count |
| The phone ended the session | The watch leaves it. Drinks still waiting are sent |
| The phone discarded a session, and the watch knew that the server had it | The watch leaves it. Drinks still waiting are refused |
| The same, but the watch didn't know that | The watch leaves it. Drinks still waiting are kept: the session is stored as a finished one with them in it |
| The phone removed one of the watch's drinks | It's gone on the watch too |
| Both started a session while apart | The watch's drinks move into the session that's live on the phone |
| Both did, and the answer to the watch's start got lost | With `WATCH_STANDALONE`, the watch asks the server which one is live. Without it, the watch sends the same start again. If the server had it already, that session is the live one, and the drinks stay in it |
| The watch started and ended a session offline, and the phone has one going | The watch's session is stored as a finished one, and the phone's keeps going |
| The phone started a session that hasn't reached the server yet, and the watch logs into it | The watch waits briefly, then creates the session itself. The phone's own start changes nothing after that |
| The same, but the phone no longer shows that session: it was ended or discarded there while offline | The watch waits briefly, then stores it as a finished one with the watch's drinks in it |

## Reading the state

`SessionSync.link`:

- `connecting`: the first moment after launch.
- `signedOut`: only the phone can help.
- `ready`: signed in, nothing waiting.
- `waiting(count)`: signed in, with writes the server doesn't have yet. Logging goes on as usual.
