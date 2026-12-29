import {test, expect} from '../fixtures/sessionCleanup';
import {SessionPage} from '../pages/SessionPage';
import {trackErrors} from '../fixtures/consoleErrors';
import {openHomeWithRemoteFlags} from '../fixtures/featureFlags';
import {
  serveNoSessionPhotos,
  serveOneSessionPhoto,
} from '../fixtures/sessionPhotos';

/**
 * The session detail page (Sessions v2 RFC §9): the activity page a saved
 * session opens into, evolved from the old summary. It shows the session's
 * name and date, its numbers, the photo gallery, the drink breakdown read
 * through the entries adapter, the note, and the edit actions for name and
 * visibility.
 *
 * The numbers come in one of two tops: a stat strip (duration, units, drinks),
 * or with `SESSION_REPLAY` on the number block of a friend's page, with the
 * photo above it (docs/session-replay.md, 1.1). Each case sets the flag for its
 * own page load, whatever the dev database says.
 *
 * The specs are self-cleaning: the session each one starts is deleted through
 * the API afterwards (`fixtures/sessionCleanup`), so the test account never
 * accumulates sessions across CI runs. Photos are
 * faked at the network boundary (see `fixtures/sessionPhotos`) rather than
 * uploaded, so nothing is left in the dev bucket and the specs do not need to
 * drive an OS file dialog.
 */
test.describe('session detail page', () => {
  test('shows the name, stats and drink breakdown for a session with no photos', async ({
    authedPage,
    sessionCleanup,
  }) => {
    const errors = trackErrors(authedPage);
    const session = new SessionPage(authedPage);

    await serveNoSessionPhotos(authedPage);
    await openHomeWithRemoteFlags(authedPage, {SESSION_REPLAY: false});

    await session.startLiveSession();
    sessionCleanup.add(session.currentSessionId());
    await session.logOneDrink();
    const loggedUnits = await session.totalUnits().innerText();
    await session.save();

    // The header carries a name. A session started in the app gets the
    // generated default ("Friday evening"), so this is never blank.
    await expect(session.summaryScreen()).toBeVisible();
    await expect(session.detailName()).not.toHaveText('');

    // The stat strip: the units match what was logged, and the drink count is
    // the one drink. Duration shows because this was a live session.
    await expect(session.detailStat('units')).toHaveText(loggedUnits);
    await expect(session.detailStat('drinks')).toHaveText('1');
    await expect(session.detailStat('duration')).toBeVisible();
    await expect(session.detailReplaySummary()).toHaveCount(0);

    // The breakdown lists exactly the one type that was logged.
    await expect(session.detailDrinkRows()).toHaveCount(1);

    // No photos: the gallery is just the owner's add tile.
    await expect(session.addPhotoButton()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('shows the number block instead of the stats with the replay on', async ({
    authedPage,
    sessionCleanup,
  }) => {
    const errors = trackErrors(authedPage);
    const session = new SessionPage(authedPage);

    await serveNoSessionPhotos(authedPage);
    await openHomeWithRemoteFlags(authedPage, {SESSION_REPLAY: true});

    await session.startLiveSession();
    sessionCleanup.add(session.currentSessionId());
    await session.logOneDrink();
    const loggedUnits = await session.totalUnits().innerText();
    await session.save();

    await expect(session.summaryScreen()).toBeVisible();
    await expect(session.detailName()).not.toHaveText('');

    // The night plays once, and ends at what was logged. The block itself is
    // hidden from screen readers, so the lines above it say its number.
    await expect(session.detailUnits()).toHaveText(loggedUnits);
    await expect(session.detailReplaySummary()).toHaveAttribute(
      'aria-label',
      new RegExp(`, ${loggedUnits} units?, `),
    );
    await expect(session.detailStat('units')).toHaveCount(0);
    await expect(session.detailTopPhoto()).toHaveCount(0);

    // Everything below the top stays as it is without the replay.
    await expect(session.detailDrinkRows()).toHaveCount(1);
    await expect(session.addPhotoButton()).toBeVisible();

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  for (const hasReplay of [false, true]) {
    test(`shows the gallery for a session that has a photo, with the replay ${hasReplay ? 'on' : 'off'}`, async ({
      authedPage,
      sessionCleanup,
    }) => {
      const errors = trackErrors(authedPage);
      const session = new SessionPage(authedPage);

      // The session id is only known once the session starts, so the fixture
      // reads it lazily: it attaches the photo record to the session the SAVE
      // echoes back, by which point the id below is set.
      let sessionId: string | undefined;
      const {addPhoto} = await serveOneSessionPhoto(
        authedPage,
        () => sessionId,
      );
      await openHomeWithRemoteFlags(
        authedPage,
        {SESSION_REPLAY: hasReplay},
        {transformOnyxData: addPhoto},
      );

      await session.startLiveSession();
      sessionId = session.currentSessionId();
      sessionCleanup.add(sessionId);
      await session.logOneDrink();
      await session.save();
      await expect(session.summaryScreen()).toBeVisible();

      // A tile only exists for a photo that has BOTH halves: the record, read
      // off the session, and the signed url, fetched from
      // `GET /v1/images/session-photos`. So the tile being there is the proof
      // the gallery is wired end to end, and its label says it is the only one.
      const photoTile = session.galleryPhoto('Photo 1 of 1');
      await expect(photoTile).toBeVisible();

      // With the replay on the same photo is on top of the page too.
      const topPhoto = session.detailTopPhoto();
      await expect(topPhoto).toHaveCount(hasReplay ? 1 : 0);

      // And each paints the bytes that were served: `expo-image` puts them on
      // an `<img>` inside, and takes it away again if they can't be drawn.
      for (const photo of hasReplay ? [topPhoto, photoTile] : [photoTile]) {
        await expect(photo.locator('img')).toHaveAttribute(
          'src',
          /^data:image\/png/,
        );
      }

      expect(
        errors,
        `Unexpected console errors:\n${errors.join('\n')}`,
      ).toEqual([]);
    });
  }
});
