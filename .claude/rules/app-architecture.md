---
paths:
  - 'src/**'
  - 'index.js'
  - 'index.web.js'
---

# App Architecture

## Architecture Decisions

### React Native New Architecture

- Fabric renderer enabled
- TurboModules for native module integration
- Hermes JavaScript engine

### State Management Choice

- Custom Onyx library for offline-first capabilities
- Optimistic updates as default pattern
- Centralized action layer for API calls
- Direct key-value storage with automatic persistence

### Navigation Strategy

- React Navigation for cross-platform consistency
- Custom navigation state management
- Deep linking support

## Special Considerations

### Offline-First Architecture

- All features work offline
- Optimistic updates with rollback
- Queue-based request handling
- Conflict resolution strategies

### Mobile-Specific Notes

- Push notifications via Pusher
- Image picker, camera access, and image processing
- Local SQLite database for offline storage

### Security

- Firebase Authentication as primary auth provider (email/password and Google Sign-In)
- Encrypted auth token storage (`encryptedAuthToken`) persisted in Onyx
- Session tokens treated as opaque credentials: no client-side JWT parsing
- Runtime permissions managed via `react-native-permissions`

## Known Integration Points

### With kiroku-api

- REST API communication over `fetch`
- Dynamic staging/production API root selection
- Offline request queue replayed on reconnection

### With Firebase

- Auth provider for email/password and Google Sign-In
- Session lifecycle managed in `src/libs/actions/Session/`
