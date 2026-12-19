# A card-size file for session photos

A second, smaller file for each session photo, made for the feed card. The file uploaded today stays as it is and keeps serving the viewer.

**Status: proposal.** It waits for Petr's pick of the size and format from the comparison page (P1 below). Nothing here is built.

This builds on the feed spec ([`session-feed.md`](./session-feed.md), §4.1 and §8.4).

---

## 1. Why

- A session photo is resized once, on the phone, to 1080 wide as a JPEG at 0.7 (`CONST.IMAGE_UPLOAD_PROFILE.session`). The card, the gallery tiles and the viewer all load that one file.
- In production on 2026-12-19 there were 97 session photo files: median 280 KB, nine in ten under 518 KB, the largest 830 KB.
- A whole feed page of JSON is 3 to 5 KB on the wire. One photo outweighs it about sixty times, so photos are most of what a feed load costs on mobile data.
- A phone keeps a photo on disk once it has loaded it, so the cost is paid once per photo and device. The saving is on that first load.

The card is as wide as the screen minus 32 (`ph4` on Home's content), and the photo fills it:

| Screen                | Card width | Screen pixels across |
| --------------------- | ---------- | -------------------- |
| 375 pt at 2x          | 343 pt     | 686                  |
| 390 pt at 3x          | 358 pt     | 1074                 |
| 393 pt at 3x          | 361 pt     | 1083                 |
| 440 pt at 3x          | 408 pt     | 1224                 |
| Android, 360 dp at 3x | 328 dp     | 984                  |

So the 1080 file gives a 3x phone about one image pixel per screen pixel. The comparison page shows how much less still looks the same at arm's length.

The upload is also lightly compressed: 0.7 through an iPhone's encoder comes to about 1.7 bits per pixel in production. That suits the original, which the viewer zooms into, and it's why a card file can be so much smaller.

What the photos are, from the 95 records behind those files: 78% are 3:4 portrait (1080 x 1440) and 15% are 4:3 landscape (1080 x 810). 17 of the 64 sessions they sit on have several, and 8 of those mix portrait and landscape. That mix matters in §4.6.

---

## 2. Decisions

| #   | Decision                  | Choice                                                                                                                                                                |
| --- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Size and format           | **Open, Petr's pick.** Recommended: W of 960 px, WebP, quality 80. The comparison page also offers 828 px (leaner) and 1080 px (the same pixels, only encoded again). |
| P2  | Where the file is made    | **On the server, in `POST /v1/images/finalize`.** Not a second upload from the app (§6).                                                                              |
| P3  | What a photo record gains | **An optional `card: {path, w, h}`.** Absent means there's no card file and the original is used. That fallback holds everywhere.                                     |
| P4  | What the feed sends       | **`card` with a signed url of its own**, beside everything it sends today. `url` stays the original.                                                                  |
| P5  | Which file a card loads   | **The app picks per photo**: the card file where it covers the frame well enough, the original where it doesn't.                                                      |
| P6  | The viewer                | **Keeps the original.**                                                                                                                                               |
| P7  | Older app builds          | **Nothing changes for them.** They don't know `card` and load the original as today.                                                                                  |
| P8  | Photos that already exist | **A one-off backfill**, on dev first, in production only on Petr's go.                                                                                                |

P1 is Petr's. P2 to P8 are proposals that stand unless he changes them.

---

## 3. The card file

- **`min(W, w)` wide**, the height in proportion. Never upscaled: a photo already narrower than W is only encoded again.
- **Made from the uploaded file**, because the server has nothing larger. The comparison page made its candidates the same way, from the 1080 JPEG, so what Petr judged there is what gets served.
- **Kept only when it's smaller in bytes than the original.** If it isn't, the record gets no `card`.
- **Turned the right way up, with no metadata.** Its `w` and `h` are read from the encoded file, so they're the server's word. The original's `w` and `h` stay the client's.
- **Private**, like the original, and stored at `session_images/<uid>/<sessionId>/card/<photoId>.webp`. The photo id is already the uuid in the original's file name.

- **Encoded as the comparison page did it**, so what's served is what was judged: a Lanczos resize, then WebP at quality 80 with `effort: 6` and `smartSubsample`.

What that saves, measured on the page's nine test photos (264 KB on average as today's file, against 304 KB in production) and scaled to production's median of 280 KB:

| Card file, WebP at quality 80 | Share of today's file | A typical photo  |
| ----------------------------- | --------------------- | ---------------- |
| 1080 px                       | 44%                   | about 123 KB     |
| **960 px (recommended)**      | **36%**               | **about 102 KB** |
| 828 px                        | 30%                   | about 83 KB      |
| 720 px (not advised)          | 25%                   | about 69 KB      |

Most of the saving comes from encoding the file again, not from the pixels: at 1080 it's already 56%. JPEG from the best encoder is about a quarter larger than WebP at the same quality, and AVIF about a tenth smaller. Because the record names the card file's path, its format can change later without a change to this contract.

---

## 4. Contract

### 4.1 The stored record

```ts
// user_drinking_sessions/<uid>/<sessionId>/photos/<photoId>
type StoredSessionPhoto = {
  path: string;
  w: number;
  h: number;
  added_at: number;
  added_by: string;

  /** The card-size file. Absent: there is none, use `path`. */
  card?: {path: string; w: number; h: number};
};
```

Rules the server has to keep:

- **Only the server writes `card`**: finalize, and the backfill.
- **A whole-session save can't take it away or make one up.** `POST /v1/sessions/update` stores the session as the phone sent it, `photos` included, and the phone sends the records it has cached (`withCachedPhotos` in the app). A copy cached before the backfill has no `card`. Stored as sent, it would drop the field and leave the file behind with no record naming it. So for every photo id that's in both the payload and the stored session, `card` comes from the stored record, and whatever the payload says about it is ignored. That route already carries visibility and caption over from the stored session when a payload leaves them out. This needs a test.
- **Nothing else stands in the way of storing it.** `checkPhoto` checks the five fields it knows and leaves the rest alone. `card` sits at depth 4 of the 8 that `checkSessionLimits` allows. The op path never writes photos, and finalize already refuses a shared session's projection.
- **A card path is only ever the derived one**, `session_images/<uid>/<sessionId>/card/<photoId>.webp`. A record whose `card.path` is anything else is read as having no card. Because of the extra `card/` segment, `isOwnedObjectPath` refuses the path, so a client can never finalize or delete a card file by naming it. The same check can't be reused to sign one, then: signing compares the stored path with the derived one.
- **Reads that pass a session on as stored will carry `card` from the first day**, without a url: `sessionForFriend` spreads the session, and so does the owner's own session read. That gives away nothing new. It's a path of the same kind as `path`, which the same readers already get.

### 4.2 `POST /v1/images/finalize`

Today finalize never sees the bytes: the phone PUTs them straight to the bucket and finalize reads the object's metadata. With this it downloads the object once, and that's the real change in this route.

For a session photo:

1. Every check finalize makes today, unchanged and first: the caller's own path, `w` and `h`, the session, the object's size (5 MiB) and type, moderation, the cap of 20 photos.
2. Download the object and make the card file with `sharp`.
3. Upload it.
4. Write the record, `card` included, in the one write there is today. The update that goes to the uploader and to their other devices is that record, so they have `card` at once.

Guards:

- **A failed card never fails the upload.** Whatever goes wrong in steps 2 and 3, the photo is stored without `card` and the error is logged. The fallback covers it.
- **A limit on decoded pixels** (`limitInputPixels`), far below sharp's default: for example 24 megapixels. `w` and `h` are the client's word and bounded only at 20,000 a side, and a 5 MiB file can decode to more memory than an instance has (512 MiB, shared by up to 80 requests).
- **A retried finalize** makes the same file at the same path.
- **No second moderation**: the card is made from a file that has just passed.
- Avatars are untouched.

What it costs:

- **`sharp` is the API's first native dependency.** The deploy bundle is built by tsup and installed on Cloud Build with `bun install --frozen-lockfile` from the slim `dist/package.json` and `dist/bun.lock`. sharp has to stay external to the bundle, and that frozen install has to bring its Linux binary. `scripts/check-deploy-package.sh` already installs and boots the bundle in CI; it should resize one image too, so a missing binary fails there and not in a deploy.
- **Finalize gets slower** by a download, a resize and an upload. The resize and the encode took 70 to 300 ms a photo on one laptop core, depending on the photo and on `effort`. The download and the upload come on top. Measure it on dev before production.

### 4.3 `GET /v1/feed`

```ts
photos?: Record<
  PhotoId,
  {
    path;
    w;
    h;
    added_at;
    url: string; // the original, as today
    expires_at: number; // for both urls
    card?: {path: string; w: number; h: number; url: string};
  }
>;
```

- **Added on purpose, like every feed field.** `signablePhotos` copies a photo field by field, so `card` stays on the server until it's named there. `FEED_PHOTO_KEYS` gains `card`, with a key list of its own for what's inside, and the allowlist test walks both.
- **`card` goes out with a url or not at all.** If its signature fails, or its path isn't the derived one, the photo goes out as it does today.
- **`url` stays the original**, signed as today. That's what keeps older builds working (§4.6) and gives the viewer its file without another request.
- **This doubles the signatures** for photos that have a card. On a deployed function each one is a call to IAM `signBlob`, eight at a time (`PHOTO_SIGN_CONCURRENCY`). Each second url also adds to the page: roughly 0.3 KB on the wire, an estimate, since a signature is 256 random bytes sent as hex. Against what a card file saves that's small, but it's a cost on every page read, so §8 names the way out.

### 4.4 `GET /v1/images/session-photos`

The same `card`, with its url. Your own sessions aren't in the feed's answer, so your own cards get their urls here (`useFeedPhotos`), and so does any card whose urls have expired.

This route spreads the stored record. From piece A on it would send `card` without a url. From piece B on it sends `card` with a url, or leaves it out.

### 4.5 Deleting

Whatever removes a photo's file removes its card file. The card path is derived from the photo id here too, never read from the record, so a record that lost its `card` still loses its file. A file that's already gone is fine.

- **One photo** (`POST /v1/images/session-photo/delete`) deletes the object at the record's `path`. It needs the card path added.
- **A session** (kiroku-api#237) collects `path` from each record and checks it with `isOwnedObjectPath`, which refuses a card path. It needs the card path added for each photo id.
- **An account** is cleared by prefix (`session_images/<uid>/`), which covers card files as it is.
- **Reports** keep naming the original's `path`. The report route's pattern matches nothing else, and the viewer, where a photo is reported, shows the original.

### 4.6 What the app does

```ts
type SessionPhoto = {
  path: string;
  w: number;
  h: number;
  added_at: Timestamp;
  added_by: UserID;
  card?: {path: string; w: number; h: number};
};

// With urls, from the feed or from session-photos
type SignedSessionPhoto = SessionPhoto & {
  url: string;
  expires_at: number;
  card?: {path: string; w: number; h: number; url: string};
};
```

- **One pure function picks the file for each photo on a card.** The pixels a photo needs across are the frame's width in screen pixels, times how far the frame's crop scales it up. The card file is used when it's at least about two thirds of that wide, which is a stretch of 1.5. Otherwise the original is. The number is set together with W, because it's the same judgment: the largest iPhone sits at 1.28 with W at 960 and at 1.48 with 828, and a landscape card file in a portrait frame at 1.9.
- **Why not always the card file.** The first photo sets the frame for all of them (§8.4 of the feed spec). A landscape photo in a frame set by a portrait one is cropped to fill it, and today a 1080 x 810 photo shows only 648 of its pixels across the card. A card file would leave 576 with W at 960, and under 500 with 828. In production 3 of the 31 photos that aren't first in their session are in this case. The same function also covers a wide card on web.
- **`cacheKey` is the path of the file that's loaded**: `card.path` for the card file, `path` for the original. The two never share a cache entry, so a card file can't turn up in the viewer.
- **No `card`, no url for it, or a card file that won't load: the original**, exactly as today.
- **The viewer keeps the original** (`url`, `path`). It may show the card file, already on disk, as its placeholder while the original loads.
- **Older builds** know `path`, `w`, `h`, `added_at`, `url` and `expires_at`. The feed code spreads a photo into the session it builds and reads only those, and Onyx stores what it's sent, so `card` rides along unread. They keep loading the original, nothing breaks, and the saving arrives as people update. A whole-session save from one of them sends `card` back as it got it, and §4.1 settles the rest.
- **Gallery tiles and the friend's session page** keep the original for now (§8).

---

## 5. Photos that already exist

Production holds 95 photo records. None has a card file, and photos stored between pieces A and D won't either if their card failed.

- **A one-off backfill** makes the card file with the same function finalize uses, and writes `card` to the record. It skips records that already have one, so it can be run again.
- **It runs as a job**, in pages, beside the other maintenance jobs under `/v1/jobs`, with a dry run that only counts.
- **Dev first.** In production only on Petr's go: it writes production data.
- **Nothing is pushed to devices.** Friends get `card` with their next feed page. The owner's device gets it with its next session read, and until then shows the original it already has on disk.
- **Until it has run, the fallback applies**, so nothing depends on when.

On 2026-12-19 the bucket held 97 session photo objects for those 95 records. Two files have no record. That isn't this work, but the cleanup that follows kiroku-api#237 should know.

---

## 6. Turned down

- **A second upload from the app.** Only new builds would send one, each platform encodes differently, the poster pays for it in upload on mobile data, and the backfill needs server-side code anyway.
- **A function triggered by the upload.** It runs after finalize has answered, so every reader would need a "card not made yet" state, and it races a delete.
- **A resizing proxy or an image CDN.** The photos are private and read through short-lived signed urls. A proxy would need its own copy of the privacy rules.

---

## 7. Pieces

| Piece                                                                                             | Repo       | Needs   |
| ------------------------------------------------------------------------------------------------- | ---------- | ------- |
| A. The card file on finalize, `card` carried through whole-session saves, the delete paths, tests | kiroku-api | P1      |
| B. `card` in `/v1/feed` and `session-photos`, the allowlist test, OpenAPI, §4.1 of the feed spec  | kiroku-api | A       |
| C. Types, the picking function with tests, the card, the viewer's placeholder                     | Kiroku     | nothing |
| D. The backfill job: dev, then production on Petr's go                                            | kiroku-api | A       |

- A comes before B and D. C can merge at any time, because without `card` it does what the app does today.
- **A needs a check on dev**: upload a photo, see both files and the record, save the session whole from a stale copy, delete the photo, delete the session.
- **C needs a phone**, iOS and Android: that the card file is what loads, that it looks like the page promised, that the viewer still opens the original, and what the cache does offline.
- **D needs one look** at a backfilled photo on a phone, on dev.
- **B touches `src/routes/feed/*`**, and how the feed reads is being reworked at the same time (2026-12-19). B goes after that work or rebases on it.

---

## 8. Later

- **Sign one url per photo.** A build that can fetch the original when the viewer opens could say so, and get only the card's url in the feed. That halves the signatures again and takes the second url back out of the page.
- **The card file for gallery tiles** and the friend's session page, which draw smaller than a card.
- **Check `w` and `h` against the bytes** in finalize, now that it decodes them.
