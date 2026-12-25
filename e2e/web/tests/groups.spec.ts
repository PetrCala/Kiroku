import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {reachAuthenticatedApp} from '../fixtures/devGates';
import {readPersistedFeatureFlags} from '../fixtures/featureFlags';
import {CODE, emptyWorld, FakeGroupsApi, FLAGS, ME} from '../fixtures/groups';
import type {Call, World} from '../fixtures/groups';
import {
  ADAM,
  BARA,
  buildGroup,
  buildGroupSession,
  buildMonths,
  buildOwnGroup,
  FRIENDS,
  GROUP_ID,
  KUBA,
  PEOPLE,
  SESSION_ID,
  TERKA,
} from '../fixtures/groupWorlds';
import {FriendsPage} from '../pages/FriendsPage';
import {GroupsPage} from '../pages/GroupsPage';
import {HomePage} from '../pages/HomePage';
import {NotificationsPage} from '../pages/NotificationsPage';
import {SessionPage} from '../pages/SessionPage';

/**
 * Groups, shown to people as "Crews" (docs/groups.md). The server's answers are
 * faked in the page (`fixtures/groups.ts`), so nothing is written anywhere and
 * the specs don't need a kiroku-api that has the routes.
 */

const INVITE_ID = '-Ne2eInvite000000001';

function world(overrides: Partial<World> = {}): World {
  return emptyWorld({friends: FRIENDS, people: PEOPLE, ...overrides});
}

function invite(): World['invites'] {
  return {
    [INVITE_ID]: {
      name: 'Parta z práce',
      icon: 'owl',
      invited_by: KUBA,
      invited_at: Date.now() - 60_000,
    },
  };
}

/** A session of a friend's, as a group's feed carries it. */
function feedSession(owner: string, id: string, startTime: number) {
  return {
    owner,
    id,
    session: {
      schema_version: 2,
      start_time: startTime,
      end_time: startTime + 60_000,
      ongoing: false,
      timezone: 'Europe/Prague',
      type: 'live',
      visibility: 'friends',
      entries: {e1: {ts: startTime, key: 'beer', count: 2}},
    },
  };
}

/** Boot on Home with the fake in place, then go to `path`. */
async function open(
  page: Page,
  state: World,
  path = '/social',
): Promise<FakeGroupsApi> {
  const api = new FakeGroupsApi(state);
  await api.install(page);
  await page.goto('/');
  await reachAuthenticatedApp(page);
  await expect.poll(() => readPersistedFeatureFlags(page)).toEqual(state.flags);
  await page.goto(path);
  return api;
}

test.describe('groups', () => {
  test('are nowhere with the flag off', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({
        flags: {...FLAGS, GROUPS: false},
        groups: {[GROUP_ID]: buildGroup()},
        invites: invite(),
      }),
      '/',
    );
    // The stored sign-in can still have the flag on, from the server it was made
    // on. Until this one's flags came the app may have asked for the groups.
    const earlyCalls = api.groupCalls().length;
    await page.goto('/social');

    // The list is on screen, so what's missing from it is really missing.
    await expect(new FriendsPage(page).friendList()).toBeVisible();
    await expect(page.getByText(PEOPLE[KUBA].name).first()).toBeVisible();
    await expect(groups.strip()).toHaveCount(0);
    await expect(groups.firstGroupLine()).toHaveCount(0);
    await expect(groups.id(/^group-invite-row-/)).toHaveCount(0);

    await page.goto(`/g/${CODE}`);
    await expect(groups.id('group-join-unavailable')).toBeVisible();
    expect(api.groupCalls().slice(earlyCalls)).toEqual([]);
  });

  test('can be made, then invited to', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await open(page, world());

    await groups.firstGroupLine().click();
    await groups.id('group-name').fill('Pivaři');
    await groups.id('group-form-submit').click();

    await expect(groups.id('GroupInviteScreen')).toBeVisible();
    await expect(groups.id('group-invite-name')).toHaveText('Pivaři');
    await expect(groups.id('group-invite-link')).toContainText(`g/${CODE}`);
    await expect(groups.id('group-invite-qr')).toBeVisible();

    const [create] = api.callsTo('POST', /^\/v1\/groups$/);
    expect(create.body).toMatchObject({name: 'Pivaři'});

    await groups.backFrom('GroupInviteScreen').click();
    await expect(groups.groupScreen()).toBeVisible();
    await expect(groups.groupScreen()).toContainText('Pivaři');
    await expect(groups.id('group-only-you')).toBeVisible();
  });

  test("have no form behind the browser's Back button once made", async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(page, world());

    await groups.firstGroupLine().click();
    await groups.id('group-name').fill('Pivaři');
    await groups.id('group-form-submit').click();
    await expect(groups.id('GroupInviteScreen')).toBeVisible();

    await page.goBack();
    await expect(groups.groupScreen()).toBeVisible();
    await expect(groups.groupScreen()).toContainText('Pivaři');
    await expect(groups.id('group-name')).toHaveCount(0);

    await page.goBack();
    await expect(groups.strip()).toBeVisible();
    await expect(groups.groupScreen()).toHaveCount(0);
    await expect(groups.id('group-name')).toHaveCount(0);
    expect(api.callsTo('POST', /^\/v1\/groups$/)).toHaveLength(1);
  });

  test('are joined through a link', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const group = buildGroup();
    delete group.members[ME];
    const api = await open(
      page,
      world({
        groups: {},
        codes: {
          [CODE]: {
            groupID: GROUP_ID,
            preview: {
              name: group.name,
              icon: group.icon,
              member_count: 4,
              friend_ids: {[KUBA]: true, [TERKA]: true},
            },
          },
        },
      }),
      `/g/${CODE}`,
    );

    await expect(groups.id('group-join-title')).toHaveText('Join Pivaři?');
    await expect(groups.id('JoinGroupScreen')).toContainText('4 people.');
    await expect(groups.id('JoinGroupScreen')).toContainText('Kuba');
    expect(api.callsTo('POST', /join/)).toEqual([]);

    await groups.id('group-join-button').click();
    await expect(groups.groupScreen()).toBeVisible();
    await expect(groups.id('group-people-count')).toBeVisible();
    expect(api.callsTo('POST', /^\/v1\/groups\/join$/)[0].body).toMatchObject({
      code: CODE,
    });
  });

  test('say when a link is dead', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    await open(page, world(), '/g/zzzzzzzz23');

    await expect(groups.id('group-join-gone')).toContainText(
      "This link doesn't work any more",
    );
    await expect(groups.id('group-join-button')).toHaveCount(0);
  });

  test('say when a group is full', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    await open(
      page,
      world({
        codes: {
          [CODE]: {
            groupID: GROUP_ID,
            preview: {name: 'Pivaři', icon: 'fox', member_count: 40},
          },
        },
      }),
      `/g/${CODE}`,
    );

    await expect(groups.id('group-join-full')).toContainText('is full');
    await expect(groups.id('group-join-button')).toHaveCount(0);
  });

  test("compare the month only once you've agreed", async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({
        groups: {[GROUP_ID]: buildGroup()},
        months: {[GROUP_ID]: buildMonths()},
      }),
      `/groups/${GROUP_ID}`,
    );

    await expect(groups.id('group-people-count')).toHaveText('5 people');
    await expect(groups.id('group-non-friends')).toContainText('1 person');
    await expect(groups.id('group-month-offer')).toBeVisible();
    await expect(groups.id(/^group-month-count-/)).toHaveCount(0);
    expect(api.callsTo('GET', /\/month$/)).toEqual([]);

    await groups.id('group-month-accept').click();
    await expect(groups.id(`group-month-count-${KUBA}`)).toHaveText(
      '12 of 22 alcohol-free days',
    );
    await expect(groups.id(`group-month-usual-${KUBA}`)).toHaveText('Beer');
    await expect(groups.id(`group-month-row-${KUBA}`)).toHaveAccessibleName(
      'Kuba Dvořák: 12 of 22 alcohol-free days, mostly beer',
    );
    // You first, then by name, whatever the numbers. Not a friend, not shown.
    const rows = await groups.monthRowIDs();
    expect(rows.slice(1)).toEqual([BARA, KUBA, TERKA]);
    expect(rows).not.toContain(ADAM);
    await expect(groups.id(`group-month-nothing-${BARA}`)).toBeVisible();
    await expect(groups.id('group-month-own-before')).toContainText('17');

    await groups.id('group-month-see-everyone').click();
    await expect(groups.id('GroupMonthScreen')).toBeVisible();
    await groups.id('group-month-stop').first().click();

    // Who has stopped isn't asked again at every visit.
    await expect(groups.groupScreen()).toBeVisible();
    await expect(groups.id('group-month-offer-folded')).toBeVisible();
    await expect(groups.id('group-month-offer')).toHaveCount(0);
    await expect(groups.id(/^group-month-count-/)).toHaveCount(0);
    expect(
      api.callsTo('POST', /compare$/).map(call => call.body),
    ).toMatchObject([{share: true}, {share: false}]);
  });

  test('keep the offer to compare folded once it was put away', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );
    const offer = groups.id('group-month-offer');
    const folded = groups.id('group-month-offer-folded');

    await groups.id('group-month-not-now').click();
    await expect(offer).toHaveCount(0);
    await expect(folded).toHaveText('Compare months with friends');
    await expect(folded).toHaveAttribute('aria-expanded', 'false');

    // It opens again when asked to, and the next visit starts without it.
    await folded.click();
    await expect(offer).toBeVisible();
    await page.reload();
    await expect(folded).toBeVisible();
    await expect(offer).toHaveCount(0);
    expect(api.callsTo('POST', /compare$/)).toEqual([]);
  });

  test("list friends' sessions, and none of the user's own", async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const sessionID = '-Ne2eFeed00000000001';
    const feed = {
      [GROUP_ID]: [feedSession(KUBA, sessionID, Date.now() - 1_000)],
    };
    await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}, feed}),
      `/groups/${GROUP_ID}`,
    );

    await expect(groups.id('session-feed-end')).toBeVisible();
    await expect(groups.feedCards()).toHaveCount(1);
    await expect(groups.id(`session-feed-card-${sessionID}`)).toContainText(
      'Kuba',
    );
  });

  test('have an empty list until a friend has a session', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );

    await expect(groups.id('group-feed-empty')).toContainText(
      'No sessions yet',
    );
    await expect(groups.feedCards()).toHaveCount(0);
  });

  test("show a session that's on, and lead to joining it", async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const session = buildGroupSession();
    const api = await open(
      page,
      world({
        groups: {[GROUP_ID]: buildGroup({sessions: {[SESSION_ID]: session}})},
        sessionPreview: {
          name: session.name,
          start_time: session.start_time,
          timezone: session.timezone,
          member_count: 5,
          host: {userID: KUBA, profile: {display_name: PEOPLE[KUBA].name}},
        },
      }),
      `/groups/${GROUP_ID}`,
    );

    const card = groups.id(`group-session-${SESSION_ID}`);
    await expect(card).toContainText('Pivo u Kuby');
    await expect(groups.id(`group-session-host-${SESSION_ID}`)).toHaveText(
      'Hosted by Kuba Dvořák',
    );
    // Friends and the host by name, and everybody else in the count.
    await expect(groups.id(`group-session-detail-${SESSION_ID}`)).toHaveText(
      /^since .+ · Kuba Dvořák, Terka Nováková and 3 more$/,
    );
    await expect(card).not.toContainText('Adam');
    // The user isn't in it, so they can still start one of their own.
    await expect(groups.id('group-start-session')).toBeVisible();
    expect(api.callsTo('GET', /\/code$/)).toEqual([]);

    await groups.id(`group-session-open-${SESSION_ID}`).click();
    await expect(groups.id('shared-session-join-title')).toContainText(
      'Pivo u Kuby',
    );
    await expect(groups.id('shared-session-join-button')).toBeVisible();
    // The tap only leads to the screen that asks.
    expect(api.callsTo('POST', /shared-sessions/)).toEqual([]);
  });

  test('have one way to open a session the user is in', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );
    await groups.id('group-start-session').click();
    await groups.id('group-start-submit').click();
    const live = new SessionPage(page).liveScreen();
    await expect(live).toBeVisible();
    await expect
      .poll(() => api.callsTo('POST', /groups\/[^/]+\/sessions$/).length)
      .toBe(1);

    await page.goBack();
    const card = groups.id(/^group-session-open-/);
    await expect(card).toHaveText('Open');
    await expect(groups.id(/^group-session-host-/)).toHaveText('You host it');
    await expect(groups.id('group-start-session')).toHaveCount(0);
    await expect(groups.id('group-invite')).toBeVisible();

    await card.click();
    await expect(live).toBeVisible();
  });

  test('close on somebody who was taken out while looking', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );
    await expect(groups.id('group-people-count')).toHaveText('5 people');

    // The page hears of it with the next thing the user does.
    delete api.world.groups[GROUP_ID];
    await groups.id('group-month-accept').click();
    await expect(groups.id('group-gone')).toBeVisible();
    await expect(groups.id('group-page')).toHaveCount(0);
    await expect(groups.id('group-start-session')).toHaveCount(0);
  });

  test('let the owner make an admin and remove somebody', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildOwnGroup()}}),
      `/groups/${GROUP_ID}/members`,
    );

    await groups.id(`group-member-menu-${KUBA}`).click();
    await groups.menuItem('Make admin').click();
    await groups.confirm('Make admin').click();
    await expect(groups.id(`group-member-role-${KUBA}`)).toHaveText('Admin');

    await groups.id(`group-member-menu-${TERKA}`).click();
    await groups.menuItem('Remove from the crew').click();
    await groups.confirm('Remove').click();
    await expect(groups.id(`group-member-${TERKA}`)).toHaveCount(0);

    expect(api.callsTo('POST', /members\/role$/)[0].body).toMatchObject({
      user_id: KUBA,
      role: 'admin',
    });
    expect(api.callsTo('POST', /members\/remove$/)[0].body).toMatchObject({
      user_id: TERKA,
    });
  });

  test('make the owner hand over before leaving', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildOwnGroup()}}),
    );

    await groups.id(`group-strip-${GROUP_ID}`).click();
    await groups.id('group-settings').click();
    await groups.id('group-settings-leave').click();
    await expect(groups.id('GroupHandOverScreen')).toBeVisible();
    await groups.id(`group-hand-over-${TERKA}`).click();
    await groups.id('group-hand-over-submit').click();

    await expect(groups.firstGroupLine()).toBeVisible();
    await expect(groups.groupScreen()).toHaveCount(0);
    expect(api.callsTo('POST', /leave$/)[0].body).toMatchObject({
      successor_id: TERKA,
    });
  });

  test('are invited to from the Friends tab', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await open(page, world({invites: invite()}));
    const row = groups.id(`group-invite-row-${INVITE_ID}`);

    await expect(row).toContainText('Parta z práce');
    await expect(row).toContainText('invited you');
    // Nobody has to answer it to get a group of their own.
    await expect(groups.firstGroupLine()).toBeVisible();
    await groups.id(`group-invite-join-${INVITE_ID}`).click();
    await expect(groups.id('group-join-title')).toHaveText(
      'Join Parta z práce?',
    );
    // Join on the row only opens the screen.
    expect(api.callsTo('POST', /respond$/)).toEqual([]);

    await groups.id('group-join-not-now').click();
    await groups.id(`group-invite-decline-${INVITE_ID}`).click();
    await expect(row).toHaveCount(0);
    expect(
      api.callsTo('POST', /respond$/).map(call => call.body),
    ).toMatchObject([{accept: false}]);
  });

  test('can be reported by somebody who is only invited', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({invites: invite()}),
      `/groups/${INVITE_ID}/invited`,
    );
    await groups.id('group-join-report').click();
    await groups.id('group-report-inappropriate-name').click();
    await groups.id('group-report-submit').click();
    await groups.confirm('OK').click();

    await expect(groups.id('group-join-title')).toBeVisible();
    await expect(groups.id('ReportGroupScreen')).toHaveCount(0);
    expect(api.callsTo('POST', /report$/)[0].body).toMatchObject({
      reason: 'inappropriate_name',
    });
  });

  test('let somebody stop comparing who hides from all friends', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({
        groups: {[GROUP_ID]: buildGroup({shares_month: true})},
        months: {[GROUP_ID]: buildMonths()},
        hidesFromAll: true,
      }),
      `/groups/${GROUP_ID}/settings`,
    );
    const compare = page.getByRole('switch', {name: 'Compare my month'});

    await expect(groups.id('group-settings-compare-detail')).toContainText(
      'You hide your data from all friends',
    );
    await expect(compare).toBeChecked();
    await compare.click();
    await expect(compare).not.toBeChecked();
    // Turning it on again waits until they stop hiding.
    await compare.click();
    await expect(compare).not.toBeChecked();
    expect(
      api.callsTo('POST', /compare$/).map(call => call.body),
    ).toMatchObject([{share: false}]);
  });

  test('wait for an answer in the notification list too', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const notifications = new NotificationsPage(page);
    const key = `group_invite:${INVITE_ID}`;
    const api = await open(
      page,
      world({flags: {...FLAGS, NOTIFICATION_BELL: true}, invites: invite()}),
      '/',
    );

    await expect(new HomePage(page).screen()).toBeVisible();
    await notifications.open();
    await expect(notifications.waitingRow(key)).toContainText('Parta z práce');
    await expect(notifications.waitingRow(key)).toContainText('Kuba');
    await expect(notifications.acceptButton(key)).toHaveAccessibleName(
      /^Join Parta z práce/,
    );

    // As on the Friends tab, this only opens the screen that asks.
    await notifications.accept(key);
    await expect(groups.id('group-join-title')).toHaveText(
      'Join Parta z práce?',
    );
    expect(api.callsTo('POST', /respond$/)).toEqual([]);

    await groups.id('group-join-button').click();
    await expect(groups.groupScreen()).toBeVisible();
    expect(
      api.callsTo('POST', /respond$/).map(call => call.body),
    ).toMatchObject([{accept: true}]);
  });

  test('start a session with whoever is ticked', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );

    await groups.id('group-start-session').click();
    for (const friend of FRIENDS) {
      await expect(groups.id(`group-start-friend-${friend}`)).toBeChecked();
    }
    await expect(groups.id(`group-start-friend-${ADAM}`)).toHaveCount(0);
    await groups.id(`group-start-friend-${BARA}`).click();
    await expect(groups.id(`group-start-friend-${BARA}`)).not.toBeChecked();
    await groups.id('group-start-submit').click();

    await expect(new SessionPage(page).liveScreen()).toBeVisible();
    await expect
      .poll(() => api.callsTo('POST', /shared-sessions\/[^/]+\/invite$/).length)
      .toBeGreaterThan(0);
    expect(api.callsTo('POST', /groups\/[^/]+\/sessions$/)).toHaveLength(1);
    const invited = api.callsTo('POST', /shared-sessions\/[^/]+\/invite$/)[0]
      .body as {
      userIds: string[];
    };
    expect([...invited.userIds].sort()).toEqual([KUBA, TERKA].sort());
  });

  test('start the session even when the group call fails', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = new FakeGroupsApi(world({groups: {[GROUP_ID]: buildGroup()}}));
    api.override = call =>
      call.method === 'POST' && /groups\/[^/]+\/sessions$/.test(call.path)
        ? {status: 500, body: {message: 'Broken'}}
        : undefined;
    await api.install(page);
    const messages: string[] = [];
    page.on('dialog', dialog => {
      messages.push(dialog.message());
      dialog.accept().catch(() => {});
    });
    await page.goto('/');
    await reachAuthenticatedApp(page);
    await expect
      .poll(() => readPersistedFeatureFlags(page))
      .toEqual(api.world.flags);
    await page.goto(`/groups/${GROUP_ID}`);

    await groups.id('group-start-session').click();
    await groups.id('group-start-submit').click();

    await expect(new SessionPage(page).liveScreen()).toBeVisible();
    await expect.poll(() => messages.join(' ')).toContain('invite');
    await expect(new SessionPage(page).liveScreen()).toBeVisible();
  });

  test('start the session while the group call gets no answer', async ({
    authedPage: page,
  }) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );
    const isGroupCall = (call: Call) =>
      call.method === 'POST' && /groups\/[^/]+\/sessions$/.test(call.path);
    api.override = call => (isGroupCall(call) ? {hang: true} : undefined);

    await groups.id('group-start-session').click();
    await groups.id('group-start-submit').click();
    await expect(new SessionPage(page).liveScreen()).toBeVisible();
    // It went out, so the session wasn't on screen for want of asking.
    await expect.poll(() => api.calls.filter(isGroupCall).length).toBe(1);
    await expect(new SessionPage(page).liveScreen()).toBeVisible();
  });

  test('start the session without a connection', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );
    const messages: string[] = [];
    page.on('dialog', dialog => {
      messages.push(dialog.message());
      dialog.accept().catch(() => {});
    });
    await expect(groups.id('group-people-count')).toBeVisible();
    await page.context().setOffline(true);
    await expect(
      groups.groupScreen().getByText('You appear to be offline.'),
    ).toBeVisible({timeout: 30_000});

    await groups.id('group-start-session').click();
    await groups.id('group-start-submit').click();
    await expect(new SessionPage(page).liveScreen()).toBeVisible();
    await expect.poll(() => messages.join(' ')).toContain('invite');
    await expect(new SessionPage(page).liveScreen()).toBeVisible();
    expect(api.callsTo('POST', /groups\/[^/]+\/sessions$/)).toEqual([]);
    await page.context().setOffline(false);
  });
});
