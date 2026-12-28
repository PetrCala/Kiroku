# Offline UX Patterns

Kiroku is offline-first. People log drinks in basements and bars where the connection is poor, so they should be able to do as much as possible without one. Every feature that talks to the server should fit one of the patterns below.

## Contents

- [How offline state is detected](#how-offline-state-is-detected)
- [How requests behave](#how-requests-behave)
- [The UX patterns](#the-ux-patterns)
- [Choosing a pattern](#choosing-a-pattern)

## How offline state is detected

[`UserConnectionProvider`](../../src/context/global/UserConnectionContext.tsx) writes the connectivity state to the `NETWORK` Onyx key. It combines what the OS reports (NetInfo) with its own probe of the kiroku-api health endpoint, because a device can report a network that leads nowhere.

Read the state with the [`useNetwork`](../../src/hooks/useNetwork.ts) hook in components, which also takes an `onReconnect` callback. The request pipeline reads it through `NetworkStore.isOffline()`.

## How requests behave

All requests go through [`src/libs/API`](../../src/libs/API/index.ts), called from action files in `src/libs/actions/`.

| Method                             | Persisted | Behavior                                                                                                                        |
| ---------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `API.write()`                      | Yes       | Applies `optimisticData` at once, then queues the request. It's sent in order when the app is online, even after a restart.     |
| `API.read()`                       | No        | Waits for the write queue to go idle, so a read doesn't overwrite optimistic data. The caller gets no response and no error.    |
| `API.makeRequestWithSideEffects()` | No        | Returns the response to the caller. Use it only when the app can't continue without the server's answer (sign-up, for example). |

What happens to a queued write that fails depends on why it failed ([`SequentialQueue`](../../src/libs/Network/SequentialQueue.ts)):

- No response, a 5xx, 408, 425 or 429: the request stays queued and is retried.
- Any other 4xx: the server rejected this payload for good, so the request is dropped and its `failureData` is applied.

A refusal is otherwise silent. Pass `refusalError` to have the user told.

`successData` is applied when the server accepts a request, `failureData` when it refuses it, and `finallyData` can replace both when they'd be identical. The `onyx` skill has [code examples](../../.claude/skills/onyx/offline-patterns.md).

When connectivity returns, or the app comes back to the foreground, [`Reconnect`](../../src/libs/actions/Reconnect.ts) fetches the updates the client missed.

## The UX patterns

### None: no offline behavior

The feature looks the same offline. Use it when there's no server interaction, or when the feature only reads data and stale data is fine. The user sees what Onyx holds, and the view updates when new data arrives.

### A: optimistic without feedback

Queue the request and carry on as if it had succeeded.

**Use when** the user should get an instant result and doesn't need to know when the server has it.

**How:** `API.write()` with `optimisticData`.

**Example:** changing the display name (`changeDisplayName` in [`actions/User.ts`](../../src/libs/actions/User.ts)).

### B: optimistic with feedback

Queue the request, and show that it hasn't been sent yet while the user is offline. Pending additions and updates are greyed out, and pending deletions are also struck through. Online, the change should simply look done.

**Use when** the user needs to know that the change will reach the server later, or that it was refused.

**How:**

- `API.write()` with `optimisticData` that sets a `pendingAction` (`add`, `update` or `delete`).
- `successData` clears the `pendingAction`.
- `failureData` sets `errors`.
- Wrap the affected UI in [`OfflineWithFeedback`](../../src/components/OfflineWithFeedback.tsx), passing `pendingAction`, `errors` and an `onClose` that dismisses the error. Dismissing a failed `add` removes the item. For other actions it clears `errors` and `pendingAction`.

**Example:** friend requests ([`actions/Friends.ts`](../../src/libs/actions/Friends.ts) and [`FriendOfflineFeedback`](../../src/components/Social/FriendOfflineFeedback.tsx)).

### C: blocking form

The user can fill in the form but can't submit it while offline. The offline indicator sits above the disabled button.

**Use when** the server has to validate the input, or its answer can't be predicted.

**How:** `FormProvider` does this by default. Pass `enabledWhenOffline` only for forms that follow pattern A or B. A confirmation modal can do the same with `shouldDisableConfirmButtonWhenOffline`.

**Example:** changing the password or email address.

### D: blocking a screen or action

The part of the screen that depends on the server doesn't work offline.

**Use when** stale data would be wrong to show and there's no form. This is the last resort.

**How:** Kiroku has no full-page blocking component. Read `isOffline` from `useNetwork()`, skip the request, and say so, with a notice or [`OfflineIndicator`](../../src/components/OfflineIndicator.tsx).

**Example:** friend search.

## Choosing a pattern

```mermaid
flowchart TD
    A{Does the feature talk to the server?} -- No --> NONE[None]
    A -- Yes --> B{Read or write?}
    B -- Read --> C{Is stale data OK?}
    C -- Yes --> NONE
    C -- No --> E{Is the UI a form?}
    B -- Write --> D{Can the server's response be predicted?}
    D -- No --> E
    D -- Yes --> F{Does the user need to know it went through?}
    E -- Yes --> PC[C: blocking form]
    E -- No --> PD[D: block the screen or action]
    F -- Yes --> PB[B: optimistic with feedback]
    F -- No --> PA[A: optimistic without feedback]
```

A and B are preferred. A request that both saves and fetches counts as a write.
