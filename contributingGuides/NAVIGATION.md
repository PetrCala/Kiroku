# Navigation

Kiroku uses [React Navigation](https://reactnavigation.org/). Its navigation layer was adapted from the [Expensify App](https://github.com/Expensify/App), so some helpers still handle layouts that Kiroku doesn't use.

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
- `RightModalNavigator`: the right-hand panel, with a stack each for drinking sessions, profiles, settings and social screens
- `SessionsCalendarNavigator` and `DayOverviewNavigator`
- `OnboardingModalNavigator`, which is always mounted. `OnboardingGuard` opens it.
- The "not found" and add-friend screens

`NAVIGATORS.ts` also names central pane, left modal and full screen navigators. They aren't mounted, so don't add screens to them.

## Navigating

Use `Navigation` with routes from `ROUTES`. Don't hardcode path strings.

```ts
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';

Navigation.navigate(ROUTES.SETTINGS_ACCOUNT);
Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId));
```

- `Navigation.goBack(fallbackRoute)`: goes back. If the current screen is the first one in its navigator, it goes to `fallbackRoute`, so a screen opened by deep link still has somewhere to return to.
- `Navigation.dismissModal()`: closes the open modal.
- `Navigation.popModalFlow()`: closes the topmost modal flow and keeps what's underneath.
- `Navigation.resetToHome()`: clears the stack back to Home.

Some routes accept a `backTo` param, which the destination screen passes to `goBack`.

`navigate` stores the route and replays it if the navigation container isn't ready yet.

## Adding a screen

1. Add the name to `src/SCREENS.ts`.
2. Add the route to `src/ROUTES.ts`, with a `getRoute` builder if it takes params.
3. Add its params to the navigator's param list in `src/libs/Navigation/types.ts`.
4. Register the component in its navigator. For the right-hand panel, that's the matching stack in `AppNavigator/ModalStackNavigators/index.tsx`, with a lazy `require`.
5. Map the screen to its route in `linkingConfig/config.ts`, so deep links and web URLs work.

## Why `getMinimalAction` exists

`navigate` turns a path into a React Navigation action with `getActionFromState`. That action is nested and starts at the root, even when the user is already several navigators deep. Dispatched as it is, it can reset or duplicate the stacks in between.

[`getMinimalAction`](../src/libs/Navigation/linkTo/getMinimalAction.ts) walks down the current state while the focused route matches the action, and returns the smallest action that targets the deepest shared navigator. The history above it stays as it was.
