import {expect, type Page, type Route} from '@playwright/test';
import {reachAuthenticatedApp} from './devGates';
import {readPersistedFeatureFlags} from './featureFlags';
import {fetchAnswer} from './fetchAnswer';
import {isApi, userIDOf} from './groups';

/**
 * A made-up world for the specs of Kiroku Plus (docs/premium.md). What matters
 * to the plan is set here: the flags, the plan's remote override, the server's
 * record of who has Plus, the sessions, and what this device remembers of the
 * ads. The rest of an app open is the test account's own.
 *
 * Nothing is written anywhere. Every write to kiroku-api is answered here, and
 * the realtime connection is cut, so another run on the same account can't
 * change this world while a test looks at it.
 */

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** The values of `ONYXKEYS` that the specs seed or read. */
export const PLUS_KEYS = {
  LAB: 'plusLab',
  NUDGES: 'plusNudges',
  PREFERENCES: 'preferences',
  STORE_STATE: 'plusStoreState',
} as const;

type Json = Record<string, unknown>;

type OnyxUpdate = {onyxMethod: string; key: string; value: unknown};

export type PlusCall = {method: string; path: string; body: unknown};

type PlusAnswer = {status?: number; body?: Json};

/** A friend with sessions on the feed. */
export type Friend = {
  id: string;
  name: string;
  /** Whether the server says that they have Plus */
  hasPlus?: boolean;
  /** When each of their sessions started */
  startedAt: number[];
};

export type PlusWorld = {
  /** Remote flag overrides. They replace the dev database's. */
  flags: Record<string, boolean>;
  /** `config/plus_plan` */
  plan?: Json;
  /** `private_userData.plus`, the server's record of who has Plus */
  record?: Json;
  /** The user's own sessions, by id */
  sessions: Record<string, Json>;
  friends: Friend[];
  /** When the account was made. The account's own time without it */
  accountMadeAt?: number;
  /** What this device remembers of the ads (`PLUS_NUDGES`) */
  nudges?: Json;
  /**
   * What a tester set (`PLUS_LAB`). Production builds don't read it. Without
   * the pretend store Plus can't be bought on the web, and no ad comes there
   */
  lab?: Json;
};

/** The sessions revamp as testers have it, with the feed. */
export const REVAMP_FLAGS = {
  SESSION_FEED: true,
  SESSION_OPS: true,
  SESSIONS_V2_SCHEMA: true,
};

let sessionCount = 0;

/** A finished session that ended `endedAgo` ago, with two beers in it. */
export function finishedSession(endedAgo: number): Record<string, Json> {
  const endTime = Date.now() - endedAgo;
  const startTime = endTime - 2 * HOUR;
  sessionCount += 1;
  return {
    [`-Ne2ePlusSession${String(sessionCount).padStart(4, '0')}`]: {
      start_time: startTime,
      end_time: endTime,
      ongoing: false,
      blackout: false,
      note: '',
      timezone: 'Europe/Prague',
      type: 'live',
      drinks: {[startTime]: {beer: 1}, [endTime - MINUTE]: {beer: 1}},
    },
  };
}

/** Finished sessions, the newest of which ended `endedAgo` ago. */
export function finishedSessions(
  count: number,
  endedAgo: number,
): Record<string, Json> {
  return Object.assign(
    {},
    ...Array.from({length: count}, (_, index) =>
      finishedSession(endedAgo + index * 3 * DAY),
    ),
  ) as Record<string, Json>;
}

/** The pretend store stands in for the App Store, and ends a purchase so. */
export function pretendStore(outcome = 'success'): Json {
  return {store: {isOn: true, outcome}};
}

/**
 * Somebody without Plus for whom every ad may come: the plan is on and for sale,
 * they've had the account and enough sessions for a while, and the last drink
 * was the day before.
 */
export function freeWorld(overrides: Partial<PlusWorld> = {}): PlusWorld {
  return {
    flags: {KIROKU_PLUS: true},
    sessions: finishedSessions(5, 26 * HOUR),
    friends: [],
    accountMadeAt: Date.now() - 400 * DAY,
    lab: pretendStore(),
    ...overrides,
  };
}

/** The server's record of somebody who pays through the App Store. */
export function paidRecord(): Json {
  const now = Date.now();
  return {
    status: 'active',
    since: now - 40 * DAY,
    expires_at: now + 20 * DAY,
    will_renew: true,
    product_id: 'kiroku.plus.monthly',
    store: 'APP_STORE',
    environment: 'SANDBOX',
    updated_at: now - DAY,
  };
}

/**
 * Close the app at the end of a test. Playwright takes the routes away before
 * the page, and whatever the app sent in between, or a route still held, would
 * reach the real account.
 */
export async function leaveApp(page: Page): Promise<void> {
  await page.goto('about:blank');
  await page.unrouteAll({behavior: 'wait'});
}

/**
 * What a device keeps from the sign-in when a test starts. Everything else it
 * holds is what the last run on the account left there.
 */
const KEPT_KEYS = [
  'config',
  'deviceID',
  'hasCheckedAutoLogin',
  'nvp_onboarding',
  'nvp_termsAcceptedVersion',
  'onyxSchemaVersion',
  'preferences',
  'preferredTheme',
  'session',
  'userDataList',
];

export class FakePlusServer {
  /** Every write the app sent, in order */
  readonly writes: PlusCall[] = [];

  /** Answer a write in another way than with an empty success. */
  answer?: (call: PlusCall) => PlusAnswer | undefined;

  private uid = '';

  private isInstalled = false;

  /** How far ahead of the real one the clock is, the server's and the page's */
  private clockShift = 0;

  constructor(
    private readonly page: Page,
    /** Set another one and `open()` again to start over in it. */
    public world: PlusWorld,
  ) {}

  writesTo(path: RegExp): PlusCall[] {
    return this.writes.filter(call => path.test(call.path));
  }

  /** Boot into the world on a device that remembers what it says, on Home. */
  async open(): Promise<void> {
    if (!this.isInstalled) {
      this.isInstalled = true;
      await this.install();
    }
    await this.prepareDevice();
    await this.page.goto('/');
    await this.arrive();
  }

  private async install(): Promise<void> {
    const {page} = this;
    await page.routeWebSocket(/\.pusher\.com\//, () => {});
    await page.route(/sockjs.*\.pusher\.com\//, route => route.abort());
    await page.route(
      url => url.pathname.endsWith('/v1/accounts:lookup'),
      route => this.lookUpAccount(route),
    );
    await page.route(isApi, route => this.handle(route));
    await watchForAds(page);
  }

  /** Leave the app and open it again, `later` later. */
  async reopen(later = 0): Promise<void> {
    if (later > 0) {
      await this.moveClock(later);
    }
    await this.page.goto('/');
    await this.arrive();
  }

  /**
   * From now until the next page load no call gets an answer, as on a bad
   * connection. The page itself keeps them: what a route still holds when a test
   * ends is sent on to the real server.
   */
  async goSilent(): Promise<void> {
    await this.page.evaluate(() => {
      window.fetch = () => new Promise<Response>(() => {});
    });
  }

  /** Home, once the app has what this world's app open says. */
  private async arrive(): Promise<void> {
    await reachAuthenticatedApp(this.page);
    await expect
      .poll(() => readPersistedFeatureFlags(this.page), {
        message: 'the flags of this world are on the device',
      })
      .toEqual(this.world.flags);
  }

  /** It's later from the next page load on, for the browser and the server. */
  private async moveClock(later: number): Promise<void> {
    this.clockShift += later;
    await this.page.addInitScript(shift => {
      const RealDate = Date;
      const now = () => RealDate.now() + shift;
      window.Date = new Proxy(RealDate, {
        construct: (target, args: [number]) =>
          args.length > 0 ? new target(...args) : new target(now()),
        apply: target => new target(now()).toString(),
        get: (target, key, receiver) =>
          key === 'now' ? now : (Reflect.get(target, key, receiver) as unknown),
      });
    }, later);
  }

  /**
   * Put the world on the device before the app runs, from an empty page of its
   * origin, so that not even the first frame shows another one.
   */
  private async prepareDevice(): Promise<void> {
    const {page, world} = this;
    const blank = '**/e2e-blank';
    await page.route(blank, route =>
      route.fulfill({contentType: 'text/html', body: '<!doctype html>'}),
    );
    await page.goto('/e2e-blank');
    this.uid = await page.evaluate(
      async ({kept, flags, plan, sessions, nudges, lab, accountMadeAt}) => {
        const openStore = (name: string) =>
          new Promise<IDBDatabase>((resolve, reject) => {
            const open = indexedDB.open(name);
            open.onerror = () => reject(open.error);
            open.onsuccess = () => resolve(open.result);
          });
        const answerOf = <T>(request: IDBRequest<T>) =>
          new Promise<T>((resolve, reject) => {
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
          });

        const firebase = await openStore('firebaseLocalStorageDb');
        const users = firebase
          .transaction('firebaseLocalStorage', 'readwrite')
          .objectStore('firebaseLocalStorage');
        type Row = {
          fbase_key: string;
          value: {uid: string; createdAt?: string};
        };
        const row = ((await answerOf(users.getAll())) as Row[]).find(entry =>
          entry.fbase_key.startsWith('firebase:authUser:'),
        );
        if (!row) {
          throw new Error('Nobody is signed in on this device');
        }
        if (accountMadeAt !== undefined) {
          row.value.createdAt = String(accountMadeAt);
          await answerOf(users.put(row));
        }
        const {uid} = row.value;
        firebase.close();

        const onyx = await openStore('OnyxDB');
        const values = onyx
          .transaction('keyvaluepairs', 'readwrite')
          .objectStore('keyvaluepairs');
        for (const key of await answerOf(values.getAllKeys())) {
          if (!kept.includes(String(key))) {
            await answerOf(values.delete(key));
          }
        }
        const config = (await answerOf(values.get('config'))) as object;
        const seeds: Record<string, unknown> = {
          config: {
            ...config,
            experiments: undefined,
            feature_flags: flags,
            plus_plan: plan,
          },
          cachedDrinkingSessions: {[uid]: sessions},
          sessionsLoadedFrom: {[uid]: 0},
          plusNudges: nudges,
          plusLab: lab,
        };
        for (const [key, value] of Object.entries(seeds)) {
          if (value !== undefined) {
            await answerOf(values.put(value, key));
          }
        }
        onyx.close();
        return uid;
      },
      {kept: KEPT_KEYS, ...world},
    );
    await page.unroute(blank);
  }

  /** Firebase reads the account again on every launch. */
  private async lookUpAccount(route: Route): Promise<void> {
    const {accountMadeAt} = this.world;
    if (route.request().method() !== 'POST' || accountMadeAt === undefined) {
      await route.continue();
      return;
    }
    const response = await fetchAnswer(route);
    if (!response) {
      return;
    }
    if (!response.ok()) {
      await route.fulfill({response});
      return;
    }
    const body = (await response.json()) as {users?: Json[]};
    body.users?.forEach(user => {
      user.createdAt = String(accountMadeAt);
    });
    await route.fulfill({response, json: body});
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (method === 'OPTIONS') {
      await route.fallback();
      return;
    }
    this.uid = userIDOf(request) ?? this.uid;
    const reply = (body: Json, status = 200) =>
      route.fulfill({
        status,
        headers: {
          'access-control-allow-origin': request.headers().origin ?? '*',
          'access-control-allow-credentials': 'true',
        },
        json: {jsonCode: status, onyxData: [], ...body},
      });

    if (method !== 'GET') {
      let body: unknown;
      try {
        body = request.postDataJSON();
      } catch {
        body = request.postData();
      }
      const call = {method, path: url.pathname, body};
      this.writes.push(call);
      const answer = this.answer?.(call);
      await reply(answer?.body ?? {}, answer?.status);
      return;
    }
    if (url.pathname === '/v1/app/open') {
      await this.openApp(route);
      return;
    }
    if (url.pathname === '/v1/feed') {
      await reply({
        onyxData: this.friendUpdates(),
        feedPage: {nextCursor: null},
      });
      return;
    }
    if (url.pathname === `/v1/users/${this.uid}/sessions`) {
      // The device has all of them already.
      await reply({
        onyxData: [
          {
            onyxMethod: 'merge',
            key: 'cachedDrinkingSessions',
            value: {[this.uid]: {}},
          },
        ],
        sessionsPage: {nextCursor: null, count: 0},
      });
      return;
    }
    if (url.pathname === '/v1/users/batch') {
      await reply({onyxData: this.friendUpdates().slice(1)});
      return;
    }
    await route.fallback();
  }

  /** The server has every session that the app has saved by now. */
  private async takeSessions(): Promise<void> {
    const stored = await readStored<Record<string, Record<string, Json>>>(
      this.page,
      'cachedDrinkingSessions',
    ).catch(() => undefined);
    this.world.sessions = stored?.[this.uid] ?? this.world.sessions;
  }

  private async openApp(route: Route): Promise<void> {
    await this.takeSessions();
    const response = await fetchAnswer(route);
    if (!response) {
      return;
    }
    if (!response.ok()) {
      await route.fulfill({response});
      return;
    }
    const body = (await response.json()) as {onyxData?: OnyxUpdate[]};
    const serverTime = Number(response.headers()['x-server-time']);
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        ...(serverTime
          ? {'x-server-time': String(serverTime + this.clockShift)}
          : {}),
      },
      json: {...body, onyxData: this.rewrite(body.onyxData ?? [])},
    });
  }

  /** The account's own app open, with this world in it. */
  private rewrite(updates: OnyxUpdate[]): OnyxUpdate[] {
    const {world, uid} = this;
    const startTimes = Object.values(world.sessions).map(session =>
      Number(session.start_time),
    );
    const valueOf = (key: string) =>
      updates.find(update => update.key === key)?.value as Json | undefined;
    const replaced: Record<string, unknown> = {
      config: {
        ...valueOf('config'),
        experiments: null,
        feature_flags: world.flags,
        plus_plan: world.plan ?? null,
      },
      cachedDrinkingSessions: {[uid]: world.sessions},
      preferences: {
        ...valueOf('preferences'),
        feed_intro_seen_at: world.accountMadeAt ?? 1,
        locale: 'en',
        session_color_palette: null,
        custom_session_color_palette: null,
      },
      nvp_preferredLocale: 'en',
    };
    const people = updates.map(update => {
      const value = update.value as Record<string, Json> | null;
      if (update.key !== 'userDataList' || !value?.[uid]) {
        return update;
      }
      const none = (held: unknown) =>
        Object.fromEntries(Object.keys(held ?? {}).map(id => [id, null]));
      const me = value[uid];
      return {
        ...update,
        value: {
          ...value,
          [uid]: {
            ...me,
            earliest_session_at: startTimes.length
              ? Math.min(...startTimes)
              : null,
            friend_requests: none(me.friend_requests),
            friends: {
              ...none(me.friends),
              ...Object.fromEntries(world.friends.map(({id}) => [id, true])),
            },
            session_invites: null,
          },
        },
      };
    });
    return [
      ...people.filter(({key}) => !(key in replaced)),
      ...Object.entries(replaced).map(([key, value]) => ({
        onyxMethod: updates.find(update => update.key === key)
          ? (updates.find(update => update.key === key)?.onyxMethod ?? 'set')
          : 'merge',
        key,
        value,
      })),
      {
        onyxMethod: 'merge',
        key: 'private_userData',
        value: {plus: world.record ?? null},
      },
      ...this.friendUpdates().slice(1),
    ];
  }

  /** The friends' sessions, and then who they are. */
  private friendUpdates(): OnyxUpdate[] {
    const {friends} = this.world;
    const items = friends.flatMap(({id, startedAt}) =>
      startedAt.map((startTime, index) => {
        const sessionId = `${id}-session-${index}`;
        return [
          `${id}_${sessionId}`,
          {
            owner_uid: id,
            session_id: sessionId,
            session: {
              schema_version: 2,
              start_time: startTime,
              end_time: startTime + HOUR,
              ongoing: false,
              timezone: 'Europe/Prague',
              type: 'live',
              visibility: 'friends',
              entries: {e1: {ts: startTime, key: 'beer', count: 2}},
            },
          },
        ] as const;
      }),
    );
    return [
      {
        onyxMethod: 'set',
        key: 'sessionFeed',
        value: {items: Object.fromEntries(items)},
      },
      {
        onyxMethod: 'merge',
        key: 'userDataList',
        value: Object.fromEntries(
          friends.map(({id, name, hasPlus = false}) => [
            id,
            {
              profile: {display_name: name, photo_url: ''},
              is_supporter: hasPlus,
            },
          ]),
        ),
      },
    ];
  }
}

/** What came up on the page, in the order it did. */
export type Sightings = {
  /** Ads of our own and the sheets about a limit, by testID */
  ads: string[];
  /** Everything that opened over the page: menus, dialogs, sheets */
  layers: string[];
  /** The screens, by address, with session ids left out */
  paths: string[];
};

const SIGHTINGS = 'e2e-plus-sightings';

/**
 * Note everything that comes up over a test's pages, however briefly. A look at
 * the page after each step would miss an ad that came and went between two.
 */
async function watchForAds(page: Page): Promise<void> {
  await page.addInitScript(key => {
    // Kept over a reload, so that a test can ask about several visits at once.
    const read = () =>
      JSON.parse(
        sessionStorage.getItem(key) ?? '{"ads":[],"layers":[],"paths":[]}',
      ) as Sightings;
    const add = (kind: keyof Sightings, value: string) => {
      const all = read();
      all[kind].push(value);
      sessionStorage.setItem(key, JSON.stringify(all));
    };
    const notePath = () => {
      const path = location.pathname.replace(
        /drinking-session\/[^/]+/,
        'drinking-session/:id',
      );
      if (read().paths.at(-1) !== path) {
        add('paths', path);
      }
    };
    const AD =
      /^plus-(home-card|feed-card|full-screen|full-screen-page|limit-sheet-.+)$/;
    const noteElement = (element: Element) => {
      const testID = element.getAttribute('data-testid') ?? '';
      if (AD.test(testID)) {
        add('ads', testID);
      }
      if (element.getAttribute('role') === 'dialog') {
        add('layers', testID || (element.textContent ?? '').slice(0, 40));
      }
    };
    new MutationObserver(records => {
      notePath();
      records.forEach(({addedNodes}) =>
        addedNodes.forEach(node => {
          if (!(node instanceof Element)) {
            return;
          }
          noteElement(node);
          node
            .querySelectorAll('[data-testid],[role=dialog]')
            .forEach(noteElement);
        }),
      );
    }).observe(document, {childList: true, subtree: true});
  }, SIGHTINGS);
}

/** What came up since the test began, or since `forgetSightings`. */
export async function readSightings(page: Page): Promise<Sightings> {
  return page.evaluate(
    key =>
      JSON.parse(
        sessionStorage.getItem(key) ?? '{"ads":[],"layers":[],"paths":[]}',
      ) as Sightings,
    SIGHTINGS,
  );
}

export async function forgetSightings(page: Page): Promise<void> {
  await page.evaluate(key => sessionStorage.removeItem(key), SIGHTINGS);
}

/** What Onyx has stored under a key on this device. */
export async function readStored<T>(
  page: Page,
  key: string,
): Promise<T | undefined> {
  return page.evaluate(
    onyxKey =>
      new Promise<T | undefined>((resolve, reject) => {
        const open = indexedDB.open('OnyxDB');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const read = open.result
            .transaction('keyvaluepairs', 'readonly')
            .objectStore('keyvaluepairs')
            .get(onyxKey);
          read.onerror = () => reject(read.error);
          read.onsuccess = () => {
            open.result.close();
            resolve(read.result as T | undefined);
          };
        };
      }),
    key,
  );
}

/**
 * Stay on Home for as long as an ad may take to come up there: the page over
 * Home waits 400 ms, and then up to 3 seconds for what's still loading.
 */
export async function waitForAds(page: Page): Promise<void> {
  await expect(page.getByTestId('Home Screen')).toBeVisible();
  await page.waitForTimeout(4_000);
}
