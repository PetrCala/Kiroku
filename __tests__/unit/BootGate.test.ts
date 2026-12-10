import {
  bootGateReducer,
  buildBootTimeline,
  canDissolveNativeSplash,
  getInitialBootGateState,
  getPendingGates,
} from '@libs/BootGate';
import type {BootGateAction, BootGateState} from '@libs/BootGate';

/**
 * The pure half of the boot splash gate: gate ordering and what opens the
 * gate. Timers live in `useBootGate` (see useBootGate.test.tsx).
 */
function run(actions: BootGateAction[]): BootGateState {
  return actions.reduce(bootGateReducer, getInitialBootGateState());
}

const SHARED_GATES: BootGateAction[] = [
  {type: 'markReady', gate: 'navigation', at: 100},
  {type: 'markReady', gate: 'theme', at: 50},
  {type: 'markOnyxMigrated', result: 'completed', at: 80},
];

const AUTH_DATA: BootGateAction[] = [
  {type: 'markReady', gate: 'userData', at: 400},
  {type: 'markReady', gate: 'preferences', at: 450},
  {type: 'markReady', gate: 'coldStartRoute', at: 500},
];

describe('bootGateReducer', () => {
  it('opens a signed-out boot on the last shared gate, without auth data', () => {
    const beforeAuth = run(SHARED_GATES);
    expect(beforeAuth.releasedAt).toBeUndefined();
    expect(getPendingGates(beforeAuth)).toEqual([
      'auth',
      'userData',
      'preferences',
      'coldStartRoute',
    ]);

    const state = bootGateReducer(beforeAuth, {
      type: 'markAuth',
      isSignedIn: false,
      at: 300,
    });
    expect(getPendingGates(state)).toEqual([]);
    expect(state.releasedAt).toBe(300);
    expect(state.releasedBy).toBe('gates');
  });

  it('holds a signed-in boot until every auth data input lands', () => {
    let state = run([
      ...SHARED_GATES,
      {type: 'markAuth', isSignedIn: true, at: 300},
      ...AUTH_DATA.slice(0, 2),
    ]);
    expect(state.releasedAt).toBeUndefined();
    expect(getPendingGates(state)).toEqual(['coldStartRoute']);

    state = bootGateReducer(state, AUTH_DATA[2]);
    expect(state.releasedAt).toBe(500);
    expect(state.releasedBy).toBe('gates');
  });

  it('does not open in any order until every gate is in', () => {
    const actions: BootGateAction[] = [
      ...AUTH_DATA,
      {type: 'markAuth', isSignedIn: true, at: 300},
      ...SHARED_GATES,
    ];
    actions.forEach((_, index) => {
      const state = run(actions.slice(0, index + 1));
      const isLast = index === actions.length - 1;
      expect(state.releasedAt !== undefined).toBe(isLast);
    });
  });

  it('lets the auth data cap stand in for missing inputs, but never for auth', () => {
    let state = run([
      ...SHARED_GATES,
      AUTH_DATA[0],
      {type: 'deadline', deadline: 'authDataCap', at: 3000},
    ]);
    // Auth still pending: the cap doesn't open the gate on its own.
    expect(state.releasedAt).toBeUndefined();
    expect(getPendingGates(state)).toEqual(['auth']);

    state = bootGateReducer(state, {
      type: 'markAuth',
      isSignedIn: true,
      at: 3200,
    });
    expect(state.releasedAt).toBe(3200);
    expect(state.releasedBy).toBe('authDataCap');
  });

  it('credits the gates, not the cap, on a signed-out boot past 3s', () => {
    const state = run([
      ...SHARED_GATES,
      {type: 'deadline', deadline: 'authDataCap', at: 3000},
      {type: 'markAuth', isSignedIn: false, at: 3500},
    ]);
    expect(state.releasedBy).toBe('gates');
  });

  it('opens on the force-hide deadline whatever is pending', () => {
    const state = run([{type: 'deadline', deadline: 'forceHide', at: 15000}]);
    expect(state.releasedAt).toBe(15000);
    expect(state.releasedBy).toBe('forceHide');
  });

  it('keeps the gate open once opened, even if inputs are withdrawn', () => {
    let state = run([
      ...SHARED_GATES,
      {type: 'markAuth', isSignedIn: true, at: 300},
      ...AUTH_DATA,
    ]);
    state = bootGateReducer(state, {
      type: 'markNotReady',
      gates: ['userData', 'preferences', 'coldStartRoute'],
    });
    expect(state.releasedAt).toBe(500);
    expect(state.readyAt.userData).toBeUndefined();
  });

  it('withdrawn inputs hold a gate that has not opened yet', () => {
    let state = run([
      {type: 'markAuth', isSignedIn: true, at: 300},
      ...AUTH_DATA,
    ]);
    state = bootGateReducer(state, {
      type: 'markNotReady',
      gates: ['userData', 'preferences', 'coldStartRoute'],
    });
    state = SHARED_GATES.reduce(bootGateReducer, state);
    expect(state.releasedAt).toBeUndefined();
    expect(getPendingGates(state)).toEqual([
      'userData',
      'preferences',
      'coldStartRoute',
    ]);
  });

  it('stamps each gate once, at its first report', () => {
    const state = run([
      {type: 'markReady', gate: 'theme', at: 10},
      {type: 'markReady', gate: 'theme', at: 20},
      {type: 'markAuth', isSignedIn: false, at: 30},
      {type: 'markAuth', isSignedIn: true, at: 40},
    ]);
    expect(state.readyAt.theme).toBe(10);
    expect(state.readyAt.auth).toBe(30);
    // The latest auth event wins for who is signed in.
    expect(state.isSignedIn).toBe(true);
  });

  it('does not open after the splash is already gone', () => {
    const state = run([
      {type: 'splashHidden', at: 100},
      ...SHARED_GATES,
      {type: 'markAuth', isSignedIn: false, at: 300},
    ]);
    expect(state.releasedAt).toBeUndefined();
    // Gates still update: Kiroku reads them for the rest of the session.
    expect(state.readyAt.navigation).toBe(100);
  });
});

describe('canDissolveNativeSplash', () => {
  it('needs both navigation and theme', () => {
    expect(canDissolveNativeSplash(getInitialBootGateState())).toBe(false);
    expect(
      canDissolveNativeSplash(
        run([{type: 'markReady', gate: 'navigation', at: 20}]),
      ),
    ).toBe(false);
    expect(
      canDissolveNativeSplash(
        run([{type: 'markReady', gate: 'theme', at: 10}]),
      ),
    ).toBe(false);
    expect(
      canDissolveNativeSplash(
        run([
          {type: 'markReady', gate: 'theme', at: 10},
          {type: 'markReady', gate: 'navigation', at: 20},
        ]),
      ),
    ).toBe(true);
  });

  it('does not wait for auth, the migration or the auth data', () => {
    const state = run([
      {type: 'markReady', gate: 'navigation', at: 20},
      {type: 'markReady', gate: 'theme', at: 10},
    ]);
    expect(getPendingGates(state)).toEqual([
      'auth',
      'onyxMigrated',
      'userData',
      'preferences',
      'coldStartRoute',
    ]);
    expect(state.releasedAt).toBeUndefined();
    expect(canDissolveNativeSplash(state)).toBe(true);
  });

  it('is not opened by the deadlines: a force-hide leaves it to the release', () => {
    const state = run([{type: 'deadline', deadline: 'forceHide', at: 15000}]);
    expect(state.releasedBy).toBe('forceHide');
    expect(canDissolveNativeSplash(state)).toBe(false);
  });

  it('stays true once the gate has opened', () => {
    const state = run([
      ...SHARED_GATES,
      {type: 'markAuth', isSignedIn: false, at: 300},
    ]);
    expect(state.releasedAt).toBe(300);
    expect(canDissolveNativeSplash(state)).toBe(true);
  });
});

describe('buildBootTimeline', () => {
  it('summarizes the boot with what released it', () => {
    const state = run([
      ...SHARED_GATES,
      {type: 'markAuth', isSignedIn: true, at: 300},
      AUTH_DATA[0],
      {type: 'deadline', deadline: 'authDataCap', at: 3000},
    ]);
    const timeline = buildBootTimeline(state, {
      hiddenAt: 3700,
      appStateAtMount: 'background',
      backgroundMs: 1200,
      mountMsSinceProcessStart: 900,
    });
    expect(timeline).toEqual({
      readyAt: {
        navigation: 100,
        theme: 50,
        onyxMigrated: 80,
        auth: 300,
        userData: 400,
      },
      releasedAt: 3000,
      releasedBy: 'authDataCap',
      hiddenAt: 3700,
      signedIn: 'yes',
      migrationResult: 'completed',
      appStateAtMount: 'background',
      backgroundMs: 1200,
      mountMsSinceProcessStart: 900,
    });
  });

  it('reports a splash taken down outside the gate as released by none', () => {
    const timeline = buildBootTimeline(getInitialBootGateState(), {
      hiddenAt: 500,
      appStateAtMount: 'active',
      backgroundMs: 0,
      mountMsSinceProcessStart: undefined,
    });
    expect(timeline.releasedBy).toBe('none');
    expect(timeline.signedIn).toBe('unknown');
    expect(timeline.migrationResult).toBe('pending');
  });
});
