import {test, expect} from '../fixtures/auth';
import {trackErrors} from '../fixtures/consoleErrors';
import {
  FRIEND_ID_PREFIX,
  NEARBY_SESSION_ID,
  makeMatch,
  serveNearby,
} from '../fixtures/nearby';
import {HomePage} from '../pages/HomePage';
import {NearbyPage} from '../pages/NearbyPage';
import {NotificationsPage} from '../pages/NotificationsPage';

/**
 * Nearby friends (docs/nearby-join.md) from turning it on to turning it off. The
 * server's side is played in the page (`fixtures/nearby`), and so are the
 * running session and the friends. What matters most here is what leaves the
 * browser: nothing while it's off, and only the number of a map square after.
 */
const KUBA = `${FRIEND_ID_PREFIX}kuba`;
const EVA = `${FRIEND_ID_PREFIX}eva`;
const FRIENDS = {[KUBA]: 'Kuba', [EVA]: 'Eva'};

const PRAGUE = {latitude: 50.0755, longitude: 14.4378, accuracy: 20};
/** The square that point is in, worked out apart from the app's code. */
const PRAGUE_SQUARE = {z: 15, x: 17698, y: 11102};

test.describe('nearby friends', () => {
  test('sends nothing while off, only a square while on, and brings up a friend', async ({
    authedPage,
  }, testInfo) => {
    const errors = trackErrors(authedPage);
    const homePage = new HomePage(authedPage);
    const nearby = new NearbyPage(authedPage);
    const notifications = new NotificationsPage(authedPage);
    const server = await serveNearby(authedPage, {
      friends: FRIENDS,
      flags: {NOTIFICATION_BELL: true},
    });
    await authedPage.context().grantPermissions(['geolocation']);
    await authedPage.context().setGeolocation(PRAGUE);
    const attach = async (name: string) =>
      testInfo.attach(name, {
        body: await authedPage.screenshot(),
        contentType: 'image/png',
      });
    const pings = () =>
      server.nearbyRequests.filter(({path}) => path === '/v1/nearby/ping');

    // A session is running and the browser would give the position. It's off.
    await homePage.goto();
    await expect(homePage.liveSessionCard()).toBeVisible();
    await expect(nearby.homeLine()).toHaveCount(0);
    await nearby.openSettings();
    await expect(nearby.mainSwitch()).not.toBeChecked();
    // A friend can't be picked yet.
    await nearby.friendSwitch('Kuba').click();
    await expect(nearby.friendSwitch('Kuba')).not.toBeChecked();
    expect(server.nearbyRequests).toEqual([]);

    // On, but with nobody picked there is nobody to look for.
    await nearby.mainSwitch().click();
    await expect(nearby.mainSwitch()).toBeChecked();
    await expect(nearby.turnOnForAll()).toBeVisible();
    expect(pings()).toEqual([]);

    server.matches = {[KUBA]: makeMatch()};
    await nearby.friendSwitch('Kuba').click();
    await expect(nearby.friendSwitch('Kuba')).toBeChecked();
    await expect.poll(() => pings().length).toBe(1);
    const [turnOn] = server.nearbyRequests;
    const {deviceId} = turnOn.body as {deviceId: string};
    expect(turnOn).toMatchObject({
      path: '/v1/nearby/settings',
      body: {deviceId: expect.stringMatching(/.+/) as unknown, enabled: true},
    });
    // The whole body, so that anything added to it shows up here.
    expect(pings()[0].body).toEqual({
      deviceId,
      sessionId: NEARBY_SESSION_ID,
      cell: PRAGUE_SQUARE,
    });

    // The ping's answer brought a friend, and Home isn't on screen.
    await expect(nearby.banner()).toContainText('Kuba might be nearby');
    await attach('nearby-banner');

    await homePage.goto();
    await expect(nearby.homeLine()).toContainText('1 friend');
    await expect(nearby.card()).toContainText('Kuba might be nearby');
    await expect(nearby.banner()).toHaveCount(0);
    await attach('nearby-home');

    // Behind the bell too, where each button says who it is about.
    await notifications.open();
    const row = notifications.waitingRow(`friend_nearby:${KUBA}`);
    await expect(row).toContainText('Might be nearby');
    await expect(
      row.getByRole('button', {name: 'Join, Kuba', exact: true}),
    ).toBeVisible();
    await expect(
      row.getByRole('button', {name: 'Not now, Kuba', exact: true}),
    ).toBeVisible();
    await notifications.goBack();

    await nearby.openMatch(KUBA);
    await expect(nearby.answer()).toHaveText('Invite Kuba');
    await attach('nearby-friend');
    await nearby.answer().click();
    await expect(nearby.match()).toContainText('Invite sent');
    expect(
      server.writes.filter(({path}) => path.endsWith('/invite')),
    ).toMatchObject([
      {
        path: `/v1/shared-sessions/${NEARBY_SESSION_ID}/invite`,
        body: {userIds: [KUBA]},
      },
    ]);
    await nearby.done().click();
    await expect(nearby.card()).toHaveCount(0);

    // One tap on Home ends it, and it stays ended.
    await nearby.turnOffFromHome();
    await expect(nearby.homeLine()).toHaveCount(0);
    await expect
      .poll(() => server.nearbyRequests.at(-1))
      .toMatchObject({
        path: '/v1/nearby/settings',
        body: {deviceId, enabled: false},
      });
    const sentBefore = server.nearbyRequests.length;
    await homePage.goto();
    await expect(homePage.liveSessionCard()).toBeVisible();
    await nearby.openSettings();
    await expect(nearby.mainSwitch()).not.toBeChecked();
    // The queue may repeat the turn-off itself when a reload cuts it short.
    expect(
      server.nearbyRequests
        .slice(sentBefore)
        .filter(({path}) => path !== '/v1/nearby/settings'),
    ).toEqual([]);

    // Nor did the position go out in any other request.
    const everything = JSON.stringify([
      ...server.nearbyRequests,
      ...server.writes,
    ]);
    expect(everything).not.toContain('50.07');
    expect(everything).not.toContain('14.43');

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('stays off when the browser keeps the location to itself', async ({
    authedPage,
  }) => {
    const nearby = new NearbyPage(authedPage);
    const server = await serveNearby(authedPage, {friends: FRIENDS});
    await authedPage.context().clearPermissions();
    // The smallest phone there is still shows what is sent, next to the switch.
    await authedPage.setViewportSize({width: 320, height: 568});

    await nearby.openSettings();
    await expect(nearby.whatIsSent()).toContainText('sends Kiroku a square');
    await expect(nearby.whatIsSent()).toBeInViewport({ratio: 1});
    await expect(nearby.mainSwitch()).toBeInViewport({ratio: 1});
    await nearby.mainSwitch().click();
    await expect(nearby.settings()).toContainText(
      'Allow it for this site in your browser',
    );
    await expect(nearby.mainSwitch()).not.toBeChecked();
    expect(server.nearbyRequests).toEqual([]);
  });

  test('waits when the browser forgets the location, and starts again with one tap', async ({
    authedPage,
  }) => {
    const nearby = new NearbyPage(authedPage);
    const server = await serveNearby(authedPage, {friends: FRIENDS});
    const context = authedPage.context();
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(PRAGUE);
    const sent = (path: string) =>
      server.nearbyRequests.filter(request => request.path === path);

    await nearby.openSettings();
    await nearby.mainSwitch().click();
    await expect(nearby.turnOnForAll()).toBeVisible();
    await nearby.friendSwitch('Kuba').click();
    await expect.poll(() => sent('/v1/nearby/ping').length).toBe(1);

    // After a reload the browser would ask again, as Safari always says.
    await context.clearPermissions();
    await nearby.openSettings();
    await expect(nearby.allowLocation()).toBeVisible();
    await expect(nearby.mainSwitch()).toBeChecked();
    expect(sent('/v1/nearby/ping')).toHaveLength(1);
    expect(sent('/v1/nearby/clear')).toEqual([]);

    await context.grantPermissions(['geolocation']);
    await nearby.allowLocation().click();
    await expect(nearby.allowLocation()).toHaveCount(0);
    await expect.poll(() => sent('/v1/nearby/ping').length).toBe(2);
    expect(sent('/v1/nearby/clear')).toEqual([]);
  });
});
