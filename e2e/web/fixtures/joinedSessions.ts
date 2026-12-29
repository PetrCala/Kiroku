import type {
  Browser,
  BrowserContext,
  Page,
  Request,
  Route,
  WebSocketRoute,
} from '@playwright/test';
import * as fs from 'node:fs';
import {HomePage} from '../pages/HomePage';
import type {AssetCache} from './assetCache';
import {installAssetCache} from './assetCache';
import {expect, test as authTest} from './auth';
import {isApi} from './groups';
import {JoinedWorld} from './joinedWorld';
import type {LoggedUpdate, WorldOptions} from './joinedWorld';
import {ONYX_KEYS, readOnyx} from './reconnect';

/**
 * Two people out together, each in a browser of their own, for the specs of
 * joined sessions (docs/joined-sessions.md):
 *
 *     test('...', async ({joined}) => {
 *       const kuba = await joined.signIn(KUBA);
 *       const jana = await joined.signIn(JANA);
 *       // ... kuba.page logs a round
 *       await joined.deliver(JANA);
 *       // ... jana.page shows the drink
 *     });
 *
 * Both browsers sign in with the suite's one account, which is only there for
 * its Firebase token. Every request to kiroku-api is answered by the
 * `JoinedWorld` they share, and Pusher is played here too, so nothing reaches
 * either. On the way in and out the account's real id is swapped for that of
 * the person whose browser it is, so each app takes itself for that person.
 */

/** The event kiroku-api pushes updates with (`src/libs/Pusher/EventType.ts`) */
const PUSH_EVENT = 'onyxApiUpdate';
const USER_CHANNEL = /^private-user-/;
/** Pusher's 4200 to 4299: come back at once */
const RECONNECT_NOW = 4200;
/** For the app to hear of something and have it stored */
const DELIVERY_TIMEOUT = 15_000;

type PusherMessage = {event: string; data?: {channel?: string}};

type StorageState = {
  origins: Array<{indexedDB?: Array<{name: string}>}>;
};

/** Whose token a request carries, as Firebase knows them */
function realIDOf(request: Request): string | undefined {
  const token = request.headers().authorization?.replace(/^Bearer /, '');
  const payload = token?.split('.')[1];
  if (!payload) {
    return undefined;
  }
  const claims = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as {user_id?: string};
  return claims.user_id;
}

/** A request's body. A form's, as of Pusher's auth, is left as text. */
function parseBody(text: string | null): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/**
 * The suite's stored sign-in without what the app stored beside it. The
 * account's own sessions, friends and place in its update log would mix with
 * the person's, and Firebase's record is enough to be signed in.
 */
function signInOnly(storageStatePath: string): StorageState {
  const state = JSON.parse(
    fs.readFileSync(storageStatePath, 'utf8'),
  ) as StorageState;
  return {
    ...state,
    origins: state.origins.map(origin => ({
      ...origin,
      indexedDB: origin.indexedDB?.filter(({name}) => name !== 'OnyxDB'),
    })),
  };
}

/** Somebody's browser, and their line to the world */
class JoinedPerson {
  /** The account's real id, once a request has shown it */
  private realID?: string;

  /** The newest update they've been given, by a push or an answer */
  private heardUpTo = 0;

  private isOffline = false;

  /** Open Pusher connections, with the user channel each is subscribed to */
  private readonly sockets = new Map<WebSocketRoute, string | undefined>();

  constructor(
    readonly id: string,
    readonly context: BrowserContext,
    readonly page: Page,
    private readonly world: JoinedWorld,
  ) {}

  /** Attach before the first navigation. */
  async install(): Promise<void> {
    await this.page.route(isApi, route => this.answer(route));
    await this.page.routeWebSocket(/\.pusher\.com\//, socket =>
      this.connect(socket),
    );
    // What pusher-js falls back to when it doubts the socket.
    await this.page.route(/\.pusher\.com\//, route => route.abort());
  }

  /**
   * Take their connection away, or give it back. The world is behind a route,
   * which answers without a connection too, so it has to be cut off as well.
   */
  async setOffline(isOffline: boolean): Promise<void> {
    this.isOffline = isOffline;
    await this.context.setOffline(isOffline);
  }

  private toPerson(text: string): string {
    return this.realID ? text.replaceAll(this.realID, this.id) : text;
  }

  private toAccount(value: unknown): string {
    const text = JSON.stringify(value);
    return this.realID ? text.replaceAll(this.id, this.realID) : text;
  }

  private async answer(route: Route): Promise<void> {
    if (this.isOffline) {
      await route.abort('internetdisconnected');
      return;
    }
    const request = route.request();
    const headers = {
      'access-control-allow-origin': request.headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers':
        request.headers()['access-control-request-headers'] ?? '*',
      'access-control-expose-headers': '*',
      'x-server-time': String(this.world.now()),
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({status: 204, headers});
      return;
    }
    this.realID = realIDOf(request) ?? this.realID;
    const url = new URL(this.toPerson(request.url()));
    const body = request.postData();
    const answer = this.world.handle(this.id, {
      method: request.method(),
      path: `${url.pathname}${url.search}`,
      body: parseBody(body && this.toPerson(body)),
    });
    if (answer.hang) {
      return;
    }
    const {lastUpdateID} = answer.body as {lastUpdateID?: number};
    this.heardUpTo = Math.max(this.heardUpTo, lastUpdateID ?? 0);
    await route.fulfill({
      status: answer.status,
      headers,
      contentType: 'application/json',
      body: this.toAccount(answer.body),
    });
  }

  /** Be Pusher for a connection the app opens. */
  private connect(socket: WebSocketRoute): void {
    const send = (event: string, data: unknown, channel?: string) =>
      socket.send(JSON.stringify({event, channel, data: JSON.stringify(data)}));
    this.sockets.set(socket, undefined);
    socket.onClose(() => this.sockets.delete(socket));
    socket.onMessage(message => {
      const {event, data} = JSON.parse(String(message)) as PusherMessage;
      if (event === 'pusher:ping') {
        send('pusher:pong', {});
      }
      if (event === 'pusher:subscribe' && data?.channel) {
        send('pusher_internal:subscription_succeeded', {}, data.channel);
        if (USER_CHANNEL.test(data.channel)) {
          this.sockets.set(socket, data.channel);
        }
      }
    });
    send('pusher:connection_established', {
      socket_id: '1.1',
      activity_timeout: 120,
    });
  }

  private push({onyxData, ...ids}: LoggedUpdate): void {
    const event = {eventType: PUSH_EVENT, data: onyxData, ...ids};
    this.sockets.forEach((channel, socket) => {
      if (channel) {
        socket.send(
          JSON.stringify({
            event: PUSH_EVENT,
            channel,
            data: this.toAccount(event),
          }),
        );
      }
    });
  }

  /** Until the app has applied everything up to `updateID`. */
  private async waitUntilApplied(updateID: number): Promise<void> {
    await expect
      .poll(
        async () =>
          (await readOnyx<number>(this.page, ONYX_KEYS.LAST_UPDATE_ID)) ?? 0,
        {
          message: `${this.id} should have applied update ${updateID}`,
          timeout: DELIVERY_TIMEOUT,
        },
      )
      .toBeGreaterThanOrEqual(updateID);
  }

  private async pushOnceSubscribed(update: LoggedUpdate): Promise<void> {
    await expect
      .poll(() => [...this.sockets.values()].some(channel => !!channel), {
        message: `${this.id} should be subscribed to their updates`,
        timeout: DELIVERY_TIMEOUT,
      })
      .toBe(true);
    this.push(update);
    this.heardUpTo = Math.max(this.heardUpTo, update.lastUpdateID);
    await this.waitUntilApplied(update.lastUpdateID);
  }

  /** See `JoinedStage.deliver`. */
  async deliver(): Promise<void> {
    const latest = this.world.latestUpdate(this.id);
    if (latest) {
      await this.pushOnceSubscribed(latest);
    }
  }

  /** See `JoinedStage.deliverNext`. */
  async deliverNext(): Promise<void> {
    const next = this.world.updateAfter(this.id, this.heardUpTo);
    if (!next) {
      throw new Error(`${this.id} has heard of everything`);
    }
    await this.pushOnceSubscribed(next);
  }

  /** See `JoinedStage.reconnect`. */
  async reconnect(): Promise<void> {
    const countCatchUps = () =>
      this.world.callsTo('GET', /^\/v1\/app\/open\?.*updateIDFrom=/, this.id)
        .length;
    const before = countCatchUps();
    const open = [...this.sockets.keys()];
    this.sockets.clear();
    await Promise.all(
      open.map(socket =>
        socket.close({code: RECONNECT_NOW, reason: 'e2e: reconnect'}),
      ),
    );
    await expect
      .poll(countCatchUps, {
        message: `${this.id} should have asked for what they missed`,
        timeout: DELIVERY_TIMEOUT,
      })
      .toBeGreaterThan(before);
    await this.waitUntilApplied(this.world.lastUpdateID(this.id));
  }
}

/** The world, and the browsers of the people in it */
class JoinedStage {
  private readonly people = new Map<string, JoinedPerson>();

  constructor(
    readonly world: JoinedWorld,
    private readonly browser: Browser,
    private readonly storageStatePath: string,
    private readonly assetCache: AssetCache,
  ) {}

  /**
   * Open a browser as one of the world's people and wait for their Home. What
   * they should find there has to be in the world by now.
   */
  async signIn(person: string): Promise<JoinedPerson> {
    if (!(person in this.world.people) || this.people.has(person)) {
      throw new Error(`${person} isn't in the world, or has a browser already`);
    }
    const context = await this.browser.newContext({
      // Playwright restores `indexedDB` too; its type just doesn't say so.
      storageState: signInOnly(this.storageStatePath) as never,
    });
    if (this.world.hasOwnTime) {
      await context.clock.install({time: this.world.now()});
    }
    const joined = new JoinedPerson(
      person,
      context,
      await context.newPage(),
      this.world,
    );
    this.people.set(person, joined);
    await installAssetCache(context, this.assetCache);
    await joined.install();
    await new HomePage(joined.page).goto();
    return joined;
  }

  /**
   * Open the app a second time in the browser of somebody who is signed in, and
   * wait for its Home. The two tabs share what the browser stores and nothing
   * else, as real ones do. Pushes still go to the first one only.
   */
  async openTab(person: string): Promise<JoinedPerson> {
    const {context} = this.browserOf(person);
    const tab = new JoinedPerson(
      person,
      context,
      await context.newPage(),
      this.world,
    );
    await tab.install();
    await new HomePage(tab.page).goto();
    return tab;
  }

  /**
   * Let time pass at once, for the server and in every browser. What was due in
   * them meanwhile happens now, each thing once. Only for a world with a time of
   * its own (`startsAt`).
   */
  async passTime(ms: number): Promise<void> {
    if (!this.world.hasOwnTime) {
      throw new Error('This world goes by the real time');
    }
    this.world.passTime(ms);
    await Promise.all(
      [...this.people.values()].map(({context}) =>
        context.clock.fastForward(ms),
      ),
    );
  }

  private browserOf(person: string): JoinedPerson {
    const joined = this.people.get(person);
    if (!joined) {
      throw new Error(`${person} isn't signed in`);
    }
    return joined;
  }

  /**
   * Let somebody hear of what happened since they last did, as they would from
   * the server: by a push of the newest update. When that isn't the only one
   * they missed, the app sees the gap in the numbers and fetches the rest from
   * `GET /v1/updates` itself. Resolves once the app has applied it all.
   *
   * Nothing is pushed before this is called. But the answer to anything they
   * write is numbered too, so an app that writes catches up on its own: look at
   * "hasn't heard yet" before they do.
   */
  async deliver(person: string): Promise<void> {
    await this.browserOf(person).deliver();
  }

  /**
   * Only the next thing they haven't heard of, for a spec to look at what is
   * there and then gone, however late it looks. Fails when there's nothing.
   */
  async deliverNext(person: string): Promise<void> {
    await this.browserOf(person).deliverNext();
  }

  /**
   * The other way to catch up: cut their realtime connection, so the app comes
   * back and asks `GET /v1/app/open?updateIDFrom=` for what it missed. The app
   * does this at most once in five seconds, and a second try within them fails.
   */
  async reconnect(person: string): Promise<void> {
    await this.browserOf(person).reconnect();
  }

  async close(): Promise<void> {
    await Promise.all(
      [...this.people.values()].map(async ({context}) => {
        // Once the routes are gone, what the app still sends would reach the
        // real server.
        await context.setOffline(true);
        await Promise.all(
          context
            .pages()
            .map(page => page.unrouteAll({behavior: 'ignoreErrors'})),
        );
        await context.close();
      }),
    );
  }
}

type JoinedFixtures = {
  /** Who is in the world: `test.use({joinedOptions: {people, friends}})` */
  joinedOptions: WorldOptions;
  joined: JoinedStage;
};

export const test = authTest.extend<JoinedFixtures>({
  joinedOptions: [{}, {option: true}],
  joined: async (
    {browser, workerStorageState, assetCache, joinedOptions},
    use,
  ) => {
    const stage = new JoinedStage(
      new JoinedWorld(joinedOptions),
      browser,
      workerStorageState,
      assetCache,
    );
    await use(stage);
    await stage.close();
  },
});

export {expect};
export {ADAM, JANA, KUBA, NAMES, TERKA} from './joinedWorld';
export type {JoinedPerson, JoinedStage};
