# Navigation

Kiroku uses [React Navigation](https://reactnavigation.org/). Its navigation layer was adapted from the [Expensify App](https://github.com/Expensify/App) and cut down to the one layout Kiroku has: tabs, with screens opening over them. A wide browser window gets the same layout, because `index.web.js` tells the app the window is phone-sized.

## Where things live

| File or folder                                | What it holds                             |
| --------------------------------------------- | ----------------------------------------- |
| `src/SCREENS.ts`                              | Screen name constants                     |
| `src/ROUTES.ts`                               | URL paths and their `getRoute` builders   |
| `src/NAVIGATORS.ts`                           | Names of the navigators in the root stack |
| `src/libs/Navigation/linkingConfig/config.ts` | The mapping between screens and paths     |
| `src/libs/Navigation/types.ts`                | Param lists for every navigator           |
| `src/libs/Navigation/AppNavigator/`           | The navigators themselves                 |
| `src/libs/Navigation/Navigation.ts`           | The API the app uses to navigate          |
| `src/libs/Navigation/guards/`                 | Components that redirect a signed-in user |

## Structure

`AppNavigator` renders `PublicScreens` for signed-out users and `AuthScreens` for signed-in users. Both are lazy-loaded.

The signed-in root stack contains:

- `BottomTabNavigator`: the Home, Friends, Statistics and Settings tabs, defined once in `Navigators/bottomTabConfig.ts` for native and web
- `RightModalNavigator`: the right-hand panel, with a stack each for drinking sessions, profiles, settings, social screens and the notification list
- `SessionsCalendarNavigator` and `DayOverviewNavigator`
- `OnboardingModalNavigator`, which is always mounted. `OnboardingGuard` opens it.
- The "not found" screen, and the screens that invites and links open: adding a friend, joining a session or a group, nearby matching

## Navigating

Use `Navigation` with routes from `ROUTES`. Don't hardcode path strings.

```ts
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';

Navigation.navigate(ROUTES.SETTINGS_ACCOUNT);
Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId));
```

What `Navigation.navigate(route)` does depends on where the route's screen lives:

- A tab: the tab is selected, and everything open over the tabs closes.
- The right-hand panel: the screen opens inside the panel if that's what the user is looking at, or in a new panel on top if it isn't.
- Any other screen: it's pushed onto the root stack.

Navigating to the screen that's already in front, with the same params, does nothing. So a double tap opens one copy.

- `Navigation.goBack(fallbackRoute)`: goes back. On the first screen of a modal with no other modal flow open below it, it goes to `fallbackRoute`, so a screen opened by deep link still has somewhere to return to.
- `Navigation.dismissModal()`: closes the open modal.
- `Navigation.popModalFlow()`: closes the topmost modal flow and keeps what's underneath.
- `Navigation.resetToHome()`: closes everything over the tabs and selects Home.

Some routes accept a `backTo` param, which the destination screen passes to `goBack`.

`navigate` stores the route and replays it if the navigation container isn't ready yet.

To read the current state, use `navigationRef.getRootState()`. `navigationRef.getState()` returns nothing until the first navigation after a start.

## Adding a screen

1. Add the name to `src/SCREENS.ts`.
2. Add the route to `src/ROUTES.ts`, with a `getRoute` builder if it takes params.
3. Add its params to the navigator's param list in `src/libs/Navigation/types.ts`.
4. Register the component in its navigator. For the right-hand panel, that's the matching stack in `AppNavigator/ModalStackNavigators/index.tsx`, with a lazy `require`.
5. Map the screen to its route in `linkingConfig/config.ts`, so deep links and web URLs work.

## Why `getMinimalAction` exists

`navigate` turns a path into a React Navigation action with `getActionFromState`. That action is nested and starts at the root, even when the user is already several navigators deep. Dispatched as it is, it can reset or duplicate the stacks in between.

[`getMinimalAction`](../src/libs/Navigation/linkTo/getMinimalAction.ts) walks down the current state while the focused route matches the action, and returns the smallest action that targets the deepest shared navigator. The history above it stays as it was.
