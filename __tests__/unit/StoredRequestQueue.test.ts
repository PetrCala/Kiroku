/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The queue of unsent requests with the app open in two browser tabs. Each tab
 * is a copy of `PersistedRequests` with the web storage module and an Onyx of
 * its own. They share a disk, and hear of each other's writes unless a test
 * makes one miss them. `e2e/web/tests/two-tabs.spec.ts` does it in a browser.
 */
import fs from 'fs';
import type * as PersistedRequestsModule from '@userActions/PersistedRequests';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Request} from '@src/types/onyx';

type Queue = typeof PersistedRequestsModule;
type Tab = {
  queue: Queue;
  isMissingEvents: boolean;
  /** Read a key again and pass it on, as Onyx does when told that it changed */
  refresh: (key: string) => void;
};
type Callback = (value: unknown) => void;

const KEY = ONYXKEYS.PERSISTED_REQUESTS;
const SYNC_KEY = 'SYNC_ONYX';

const disk = new Map<string, unknown>();
let isDiskBroken = false;
/** Transactions run one after another, whichever tab they come from. */
let lastTransaction: Promise<unknown> = Promise.resolve();
let tabs: Tab[] = [];

function transaction<T>(run: () => T): Promise<T> {
  const result = lastTransaction.then(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
    return run();
  });
  lastTransaction = result.catch(() => undefined);
  return result;
}

/** The tabs of this test share one window, so what it says reaches them all. */
function onStorageEvent({key, newValue}: StorageEvent) {
  if (key === SYNC_KEY && newValue) {
    tabs
      .filter(tab => !tab.isMissingEvents)
      .forEach(tab => tab.refresh(newValue));
  }
}

/** As much of Onyx as the queue uses, with a cache for one tab */
function createOnyx(tab: Tab) {
  const callbacks = new Map<string, Callback[]>();
  const tell = (key: string, value: unknown) =>
    callbacks.get(key)?.forEach(callback => callback(value));
  const read = (key: string) =>
    transaction(() => structuredClone(disk.get(key)));
  const set = async (key: string, value: unknown) => {
    Promise.resolve().then(() => tell(key, value));
    const copy = structuredClone(value);
    await transaction(() => disk.set(key, copy));
    // Onyx tells the other tabs only.
    tabs
      .filter(other => other !== tab && !other.isMissingEvents)
      .forEach(other => other.refresh(key));
  };
  Object.assign(tab, {
    refresh: (key: string) => read(key).then(value => tell(key, value)),
  });
  return {
    connect: ({key, callback}: {key: string; callback: Callback}) => {
      callbacks.set(key, [...(callbacks.get(key) ?? []), callback]);
      read(key).then(callback);
      return {};
    },
    set,
    multiSet: (values: Record<string, unknown>) =>
      Promise.all(Object.entries(values).map(entry => set(...entry))),
  };
}

function openTab(platform: 'web' | 'phone' = 'web'): Tab {
  const tab = {isMissingEvents: false} as Tab;
  jest.isolateModules(() => {
    jest.doMock('react-native-onyx', () => ({
      __esModule: true,
      default: createOnyx(tab),
    }));
    jest.doMock('idb-keyval', () => ({
      __esModule: true,
      createStore: () => undefined,
      update: (key: string, change: (value: unknown) => unknown) =>
        transaction(() => {
          if (isDiskBroken) {
            throw new Error('No database');
          }
          disk.set(
            key,
            structuredClone(change(structuredClone(disk.get(key)))),
          );
        }),
    }));
    if (platform === 'web') {
      jest.doMock('@libs/StoredRequestQueue', () => ({
        __esModule: true,
        default: require<{
          default: unknown;
        }>('@libs/StoredRequestQueue/index.website').default,
      }));
    }
    tab.queue = require<Queue>('@userActions/PersistedRequests');
  });
  tabs.push(tab);
  return tab;
}

/** Until everything on its way to the disk or to a tab is there */
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** Let a tab hear that the queue has changed. */
async function hear(tab: Tab): Promise<void> {
  Object.assign(tab, {isMissingEvents: false});
  window.dispatchEvent(
    new StorageEvent('storage', {key: SYNC_KEY, newValue: KEY}),
  );
  await settle();
}

function drink(name: string): Request {
  return {
    command: 'SessionOp',
    requestID: 1,
    data: {name, idempotencyKey: `key-${name}`},
  };
}

function names(requests: Request[]): unknown[] {
  return requests.map(({data}) => data?.name);
}

function stored(): unknown[] {
  return names((disk.get(KEY) as Request[] | undefined) ?? []);
}

beforeEach(() => {
  disk.clear();
  isDiskBroken = false;
  tabs = [];
  window.addEventListener('storage', onStorageEvent);
});

afterEach(() => {
  window.removeEventListener('storage', onStorageEvent);
  jest.dontMock('react-native-onyx');
  jest.dontMock('idb-keyval');
  jest.dontMock('@libs/StoredRequestQueue');
});

describe('the queue of two tabs', () => {
  it('keeps what a tab adds without having heard of the others', async () => {
    const first = openTab();
    const second = openTab();
    await settle();

    second.isMissingEvents = true;
    first.queue.save(drink('beer'));
    first.queue.save(drink('wine'));
    await settle();
    second.queue.save(drink('cider'));
    await settle();

    expect(stored()).toEqual(['beer', 'wine', 'cider']);
    expect(names(first.queue.getAll())).toEqual(['beer', 'wine', 'cider']);
    await hear(second);
    expect(names(second.queue.getAll())).toEqual(['beer', 'wine', 'cider']);
  });

  it('keeps what both add at once, in the tabs as well', async () => {
    const first = openTab();
    const second = openTab();
    await settle();

    first.queue.save(drink('beer'));
    second.queue.save(drink('cider'));
    first.queue.save(drink('wine'));
    // Heard while the wine is on its way to the disk
    expect(names(first.queue.getAll())).toEqual(['beer', 'wine']);
    await settle();

    expect(stored()).toEqual(['beer', 'cider', 'wine']);
    expect(names(first.queue.getAll())).toEqual(stored());
    expect(names(second.queue.getAll())).toEqual(stored());
  });

  it('takes out only the request that was answered', async () => {
    const first = openTab();
    const second = openTab();
    await settle();
    first.queue.save(drink('beer'));
    await settle();
    first.queue.processNextRequest();
    second.queue.processNextRequest();

    second.isMissingEvents = true;
    first.queue.save(drink('wine'));
    first.queue.save(drink('cider'));
    await settle();
    second.queue.endRequestAndRemoveFromQueue(drink('beer'));
    await settle();

    expect(stored()).toEqual(['wine', 'cider']);
    // The other tab is still waiting for its own answer.
    expect(first.queue.getOngoingRequest()).toEqual(drink('beer'));
    expect(names(first.queue.getAll())).toEqual(['wine', 'cider']);
    first.queue.endRequestAndRemoveFromQueue(drink('beer'));
    await settle();
    expect(stored()).toEqual(['wine', 'cider']);
  });

  it('keeps a merged request whose first half was answered in the other tab', async () => {
    const first = openTab();
    const second = openTab();
    await settle();
    first.queue.save(drink('beer'));
    first.queue.save(drink('wine'));
    await settle();

    second.isMissingEvents = true;
    first.queue.processNextRequest();
    first.queue.endRequestAndRemoveFromQueue(drink('beer'));
    await settle();
    second.queue.update(0, drink('large beer'));
    await settle();

    expect(stored()).toEqual(['wine', 'large beer']);
  });

  it('does not bring back what the other tab was told to forget', async () => {
    const first = openTab();
    const second = openTab();
    await settle();
    first.queue.save(drink('beer'));
    await settle();

    second.queue.clear();
    // At once: a sign-out cancels the request being sent, and the next in the
    // queue would go out.
    expect(second.queue.getAll()).toEqual([]);
    await settle();
    first.queue.save(drink('wine'));
    await settle();

    expect(stored()).toEqual(['wine']);
  });

  it('stores the whole queue when the database cannot be changed', async () => {
    const tab = openTab();
    await settle();
    isDiskBroken = true;

    tab.queue.save(drink('beer'));
    tab.queue.save(drink('wine'));
    await settle();

    expect(stored()).toEqual(['beer', 'wine']);
    expect(names(tab.queue.getAll())).toEqual(['beer', 'wine']);
  });
});

describe('the queue of one tab', () => {
  const STEPS: Array<[string, (queue: Queue) => void]> = [
    ['a request is added', queue => queue.save(drink('beer'))],
    ['another one is', queue => queue.save(drink('wine'))],
    ['the first is being sent', queue => queue.processNextRequest()],
    ['one is added meanwhile', queue => queue.save(drink('cider'))],
    ['a queued one is replaced', queue => queue.update(0, drink('red wine'))],
    ['the first fails', queue => queue.rollbackOngoingRequest()],
    ['one is added after that', queue => queue.save(drink('rum'))],
    ['the first is sent again', queue => queue.processNextRequest()],
    [
      'it is answered',
      queue => {
        const answered = queue.getOngoingRequest();
        if (answered) {
          queue.endRequestAndRemoveFromQueue(answered);
        }
      },
    ],
    ['one is taken out', queue => queue.deleteRequestsByIndices([1])],
    ['it is cleared', queue => queue.clear()],
    ['it starts again', queue => queue.save(drink('beer'))],
  ];

  async function run(platform: 'web' | 'phone') {
    disk.clear();
    const {queue} = openTab(platform);
    await settle();
    const states: unknown[] = [];
    for (const [step, take] of STEPS) {
      take(queue);
      // eslint-disable-next-line no-await-in-loop
      await settle();
      states.push({
        step,
        disk: disk.get(KEY),
        memory: queue.getAll(),
        ongoing: queue.getOngoingRequest(),
      });
    }
    return states;
  }

  it('is stored as a phone stores it', async () => {
    const phone = await run('phone');
    expect(await run('web')).toEqual(phone);
  });
});

/** An Onyx that renames these would leave the queue in a place of its own. */
it.each([
  ['storage/InstanceSync/index.web.js', "SYNC_ONYX = 'SYNC_ONYX'"],
  ['storage/providers/IDBKeyValProvider/index.js', "DB_NAME = 'OnyxDB'"],
  [
    'storage/providers/IDBKeyValProvider/index.js',
    "STORE_NAME = 'keyvaluepairs'",
  ],
])('Onyx still has in %s: %s', (file, text) => {
  const path = require.resolve(`react-native-onyx/dist/${file}`);
  expect(fs.readFileSync(path, 'utf8')).toContain(text);
});
