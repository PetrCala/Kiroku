/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useNewFeedItems from '@hooks/useNewFeedItems';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {markFeedItemsSeen} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SessionFeedSeen} from '@src/types/onyx';

// Reading the feed isn't what this is about, and the real one reaches native
// modules Jest can't load.
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
}));

const UID = 'u1';

/** Onyx batches its writes and its subscribers hear of them a moment later. */
const settle = () =>
  new Promise<void>(resolve => {
    setTimeout(resolve, 20);
  });

function friends(sessionId: string, isOwn = false): SessionFeedItem {
  return {
    ownerID: isOwn ? UID : 'ann',
    sessionId,
    session: {start_time: 1000},
    isOwn,
  };
}

function readRecord(): Promise<SessionFeedSeen | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.SESSION_FEED_SEEN,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

type Props = {items: SessionFeedItem[]; visit: number; hasLoaded: boolean};

async function render(initialProps: Props) {
  const view = renderHook(
    ({items, visit, hasLoaded}: Props) =>
      useNewFeedItems(UID, items, visit, hasLoaded),
    {initialProps},
  );
  await act(settle);
  return {
    ...view,
    update: async (props: Props) => {
      view.rerender(props);
      await act(settle);
    },
  };
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));
beforeEach(async () => {
  await Onyx.clear();
  await settle();
});

describe('useNewFeedItems', () => {
  it('calls nothing new on the first feed a device shows, and starts from it', async () => {
    const first = [friends('s1'), friends('s2')];
    const view = await render({items: first, visit: 1, hasLoaded: true});
    expect(view.result.current.count).toBe(0);
    expect(Object.keys((await readRecord())?.[UID] ?? {})).toEqual([
      'ann_s1',
      'ann_s2',
    ]);

    await view.update({
      items: [friends('s3'), ...first],
      visit: 2,
      hasLoaded: true,
    });
    expect(view.result.current).toMatchObject({count: 1, ownerIDs: ['ann']});
  });

  it('writes no record before friends were read, or all of them would be new after', async () => {
    const view = await render({items: [], visit: 1, hasLoaded: false});
    expect((await readRecord())?.[UID]).toBeUndefined();

    await view.update({items: [friends('s1')], visit: 2, hasLoaded: true});
    expect(view.result.current.count).toBe(0);
  });

  it('keeps the count while cards scroll by, and drops it on the next visit', async () => {
    await act(async () => {
      markFeedItemsSeen(UID, []);
      await settle();
    });
    const items = [friends('s1'), friends('s2')];
    const view = await render({items, visit: 1, hasLoaded: true});
    expect(view.result.current.count).toBe(2);

    await act(async () => {
      view.result.current.markSeen([items[0], friends('mine', true)]);
      await settle();
    });
    expect(view.result.current.count).toBe(2);
    expect(Object.keys((await readRecord())?.[UID] ?? {})).toEqual(['ann_s1']);

    await view.update({items, visit: 2, hasLoaded: true});
    expect(view.result.current.count).toBe(1);
  });

  it('counts nothing on the next visit once all are marked, but what came since', async () => {
    await act(async () => {
      markFeedItemsSeen(UID, []);
      await settle();
    });
    const items = [friends('s1'), friends('s2'), friends('s3')];
    const view = await render({items, visit: 1, hasLoaded: true});
    await act(async () => {
      view.result.current.markAllSeen();
      await settle();
    });

    await view.update({items, visit: 2, hasLoaded: true});
    expect(view.result.current.count).toBe(0);
    await view.update({
      items: [friends('s4'), ...items],
      visit: 3,
      hasLoaded: true,
    });
    expect(view.result.current.count).toBe(1);
  });

  it('marks every session of a joint entry that was on screen', async () => {
    const parts = ['s1', 's2'].map(id => ({...friends(id), joinedID: 'link'}));
    const mine = {...friends('mine', true), joinedID: 'link'};
    const view = await render({items: [], visit: 1, hasLoaded: true});
    await view.update({items: parts, visit: 2, hasLoaded: true});
    expect(view.result.current.count).toBe(1);

    act(() =>
      view.result.current.markSeen([
        {joinedID: 'link', parts: [mine, ...parts]},
      ]),
    );
    await act(settle);
    expect(Object.keys((await readRecord())?.[UID] ?? {}).sort()).toEqual([
      'ann_s1',
      'ann_s2',
    ]);
  });

  it('marks no more than the page that counts', async () => {
    await act(async () => {
      markFeedItemsSeen(UID, []);
      await settle();
    });
    const pageSize = CONST.SESSION_FEED_PAGE_SIZE;
    const items = Array.from({length: pageSize + 5}, (_, index) =>
      friends(`s${index}`),
    );
    const view = await render({items, visit: 1, hasLoaded: true});
    await act(async () => {
      view.result.current.markAllSeen();
      await settle();
    });
    expect(Object.keys((await readRecord())?.[UID] ?? {})).toHaveLength(
      pageSize,
    );
  });
});

describe('markFeedItemsSeen', () => {
  it('forgets the ones seen longest ago past the limit', async () => {
    const limit = CONST.SESSION_FEED_SEEN_LIMIT;
    markFeedItemsSeen(UID, ['oldest'], 1);
    await settle();
    markFeedItemsSeen(
      UID,
      Array.from({length: limit - 1}, (_, index) => `s${index}`),
      2,
    );
    await settle();
    expect(Object.keys((await readRecord())?.[UID] ?? {})).toHaveLength(limit);

    markFeedItemsSeen(UID, ['newest'], 3);
    await settle();
    const record = (await readRecord())?.[UID] ?? {};
    expect(Object.keys(record)).toHaveLength(limit);
    expect(record).toHaveProperty('newest');
    expect(record).not.toHaveProperty('oldest');
  });

  it('keeps when a card was first seen, and other users apart', async () => {
    markFeedItemsSeen(UID, ['s1'], 1);
    await settle();
    markFeedItemsSeen(UID, ['s1'], 2);
    markFeedItemsSeen('u2', ['s1'], 3);
    await settle();
    expect(await readRecord()).toEqual({[UID]: {s1: 1}, u2: {s1: 3}});
  });
});
