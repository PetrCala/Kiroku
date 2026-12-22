/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * A shared session the user has left on this device is over for them, though
 * nothing about it changes until the server confirms it (Sessions v2 W6b).
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useIsLeavingSession, {
  useIsLeavingLiveSession,
} from '@hooks/useIsLeavingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));

const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}s1` as const;
const member = {role: 'member', status: 'active'};

async function hold(members: Record<string, unknown>): Promise<void> {
  await act(async () => {
    await Onyx.set(SHARED_KEY, {members} as unknown as SharedSession);
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
      id: 's1',
      ongoing: true,
    } as DrinkingSession);
  });
});

it('follows the leave from the tap to the answer', async () => {
  await hold({me: member});
  const session = renderHook(() => useIsLeavingSession('s1')).result;
  const live = renderHook(() => useIsLeavingLiveSession()).result;
  expect([session.current, live.current]).toEqual([false, false]);

  await hold({me: {...member, pending_removal: true}});
  expect([session.current, live.current]).toEqual([true, true]);

  // Refused: the session is the user's live one again.
  await hold({me: member});
  expect([session.current, live.current]).toEqual([false, false]);
});

it("isn't about someone else being removed", async () => {
  await hold({me: member, sam: {...member, pending_removal: true}});
  expect(renderHook(() => useIsLeavingLiveSession()).result.current).toBe(
    false,
  );
});

it("doesn't hide another session that is live meanwhile", async () => {
  await hold({me: {...member, pending_removal: true}});
  await act(async () => {
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
      id: 's2',
      ongoing: true,
    } as DrinkingSession);
  });
  expect(renderHook(() => useIsLeavingLiveSession()).result.current).toBe(
    false,
  );
  expect(renderHook(() => useIsLeavingSession(undefined)).result.current).toBe(
    false,
  );
});
