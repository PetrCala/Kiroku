/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly */

/** `useHasReadOnyx`, against real Onyx: when a key without a value has none. */
import {act, renderHook} from '@testing-library/react-native';
import Onyx, {useOnyx} from 'react-native-onyx';
import useHasReadOnyx from '@hooks/useHasReadOnyx';
import ONYXKEYS from '@src/ONYXKEYS';
import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

const KEYS = [ONYXKEYS.APP_LOADING_TEXT, ONYXKEYS.MORNING_RECAP_ENDED];
const NONE: typeof KEYS = [];

const settle = () => act(async () => waitForBatchedUpdates());

const show = (keys = KEYS) =>
  renderHook(() => {
    const [text, {status}] = useOnyx(ONYXKEYS.APP_LOADING_TEXT);
    return {text, status, isRead: useHasReadOnyx(keys)};
  });

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
  await settle();
});

it('is so once all of them have answered, also without a value', async () => {
  const {result} = show();
  expect(result.current.isRead).toBe(false);
  await settle();
  expect(result.current.isRead).toBe(true);
});

it('has the value by then', async () => {
  await Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment');
  const seen: Array<string | undefined> = [];
  renderHook(() => {
    const [text] = useOnyx(ONYXKEYS.APP_LOADING_TEXT);
    if (useHasReadOnyx(KEYS)) {
      seen.push(text);
    }
  });
  await settle();
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(['Just a moment']));
});

it('is so for one that was emptied while something else follows it', async () => {
  const other = Onyx.connectWithoutView({
    key: ONYXKEYS.APP_LOADING_TEXT,
    callback: () => {},
  });
  await settle();
  await Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment');
  await Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null);
  await settle();
  const {result} = show();
  await settle();
  // Why there's a hook for it. If this ever says `loaded`, there needn't be.
  expect(result.current.status).toBe('loading');
  expect(result.current.isRead).toBe(true);
  Onyx.disconnect(other);
});

it('renders nothing more with a later change', async () => {
  let renders = 0;
  renderHook(() => {
    renders += 1;
    return useHasReadOnyx(KEYS);
  });
  await settle();
  const before = renders;
  await Onyx.set(ONYXKEYS.APP_LOADING_TEXT, 'Just a moment');
  await settle();
  expect(renders).toBe(before);
});

it('has nothing to wait for without a key', () => {
  expect(show(NONE).result.current.isRead).toBe(true);
});
