---
paths:
  - 'src/**'
  - 'index.js'
  - 'index.web.js'
---

# App Architecture

- **Offline-first**: data lives in Onyx (SQLite on native), writes are optimistic with rollback, and requests queue until the connection is back. Read [`contributingGuides/philosophies/OFFLINE.md`](../../contributingGuides/philosophies/OFFLINE.md) before adding a write or a read from the API.
- **New Architecture** is on (Fabric, TurboModules, Hermes).
- **Push** is Firebase Cloud Messaging (`src/libs/Notification/PushNotification`).
- **Auth** is Firebase Auth (email, Google, Apple). API requests carry the Firebase ID token; don't parse tokens in the app.
- **Which API**: production and staging builds talk to the prod API, dev and ad hoc builds to dev (`src/libs/ApiUtils.ts`).
