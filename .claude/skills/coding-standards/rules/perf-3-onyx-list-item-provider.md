---
ruleId: PERF-3
title: Don't subscribe to shared data with useOnyx in each list item
---

## [PERF-3] Don't subscribe to shared data with useOnyx in each list item

### Reasoning

Individual `useOnyx` calls in renderItem create separate subscriptions for each list item, causing memory overhead and update cascades. Kiroku has no `OnyxListItemProvider`. Read shared data through a context hook from [`OnyxProvider.tsx`](../../../../src/components/OnyxProvider.tsx) (built with `createOnyxContext`), or subscribe once in the list's parent and pass the value down.

### Incorrect

```tsx
const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
```

### Correct

```tsx
const userDataList = useUserData();
```

---

### Review Metadata

Flag ONLY when ALL of these are true:

- Code is inside a renderItem function, or a component rendered once per list item
- A `useOnyx` hook is being called for data every item shares
- `OnyxProvider.tsx` has a context for that key, or the list's parent could subscribe and pass it down

**DO NOT flag if:**

- Component is not rendered per list item
- The key is specific to the item (e.g. one collection member)
- Data structure is custom and requires raw Onyx access

**Search Patterns** (hints for reviewers):

- `useOnyx`
- `renderItem`
