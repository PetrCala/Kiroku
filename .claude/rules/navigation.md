---
paths:
  - 'src/libs/Navigation/**'
  - 'src/SCREENS.ts'
  - 'src/ROUTES.ts'
  - 'src/NAVIGATORS.ts'
---

# Navigation

## Key Navigators

- **PublicScreens**: root stack for signed-out users
- **AuthScreens**: root stack for signed-in users
- **BottomTabNavigator**: Home, Friends, Statistics and Settings, always at the bottom of the signed-in stack
- **RHP (Right Hand Panel, `RightModalNavigator`)**: sessions, profiles, settings and social screens, opened over the tabs

There's one layout on every platform. More in `contributingGuides/NAVIGATION.md`.
