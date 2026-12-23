import type {Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {reachAuthenticatedApp} from '../fixtures/devGates';
import {readPersistedFeatureFlags} from '../fixtures/featureFlags';
import {CODE, emptyWorld, FakeGroupsApi, FLAGS, ME} from '../fixtures/groups';
import type {World} from '../fixtures/groups';
import {
  ADAM,
  BARA,
  buildGroup,
  buildMonths,
  buildOwnGroup,
  FRIENDS,
  GROUP_ID,
  KUBA,
  PEOPLE,
  TERKA,
} from '../fixtures/groupWorlds';
import {FriendsPage} from '../pages/FriendsPage';
import {GroupsPage} from '../pages/GroupsPage';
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
    );

    // The list is on screen, so what's missing from it is really missing.
    await expect(new FriendsPage(page).friendList()).toBeVisible();
    await expect(page.getByText(PEOPLE[KUBA].name).first()).toBeVisible();
    await expect(groups.strip()).toHaveCount(0);
    await expect(groups.firstGroupLine()).toHaveCount(0);
    await expect(groups.id(/^group-invite-row-/)).toHaveCount(0);

    await page.goto(`/g/${CODE}`);
    await expect(groups.id('group-join-unavailable')).toBeVisible();
    expect(api.groupCalls()).toEqual([]);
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
    await expect(groups.id(`group-month-count-${KUBA}`)).toHaveText('12 of 22');
    // You first, then by name, whatever the numbers. Not a friend, not shown.
    const rows = await groups.monthRowIDs();
    expect(rows.slice(1)).toEqual([BARA, KUBA, TERKA]);
    expect(rows).not.toContain(ADAM);
    await expect(groups.id(`group-month-nothing-${BARA}`)).toBeVisible();
    await expect(groups.id('group-month-own-before')).toContainText('17');

    await groups.id('group-month-see-everyone').click();
    await expect(groups.id('GroupMonthScreen')).toBeVisible();
    await groups.id('group-month-stop').first().click();

    await expect(groups.groupScreen()).toBeVisible();
    await expect(groups.id('group-month-offer')).toBeVisible();
    await expect(groups.id(/^group-month-count-/)).toHaveCount(0);
    expect(
      api.callsTo('POST', /compare$/).map(call => call.body),
    ).toMatchObject([{share: true}, {share: false}]);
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

  test('start a session with whoever is ticked', async ({authedPage: page}) => {
    const groups = new GroupsPage(page);
    const api = await open(
      page,
      world({groups: {[GROUP_ID]: buildGroup()}}),
      `/groups/${GROUP_ID}`,
    );

    await groups.id('group-start-session').click();
    // Which rows are ticked isn't readable on web (the row has no
    // `aria-checked`), so who gets the invites below is what proves it.
    for (const friend of FRIENDS) {
      await expect(groups.id(`group-start-friend-${friend}`)).toBeVisible();
    }
    await expect(groups.id(`group-start-friend-${ADAM}`)).toHaveCount(0);
    await groups.id(`group-start-friend-${BARA}`).click();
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
});
