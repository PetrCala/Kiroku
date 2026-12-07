import type {BootTimeline} from '@libs/BootGate';

/**
 * Marks the app records itself, to close the two gaps the native cold-start
 * marks leave: when the splash gate opened, and when the splash was actually
 * gone from the screen.
 */
type StartupMark = 'splashHideStart' | 'splashHidden';

type StartupMetrics = {
  init: () => void;
  mark: (name: StartupMark) => void;
  /**
   * Milliseconds since the OS spawned the process (the native
   * `nativeLaunchStart` mark), or `undefined` where that mark doesn't exist
   * (web, or a configuration that skips it).
   */
  getMsSinceProcessStart: () => number | undefined;
  /**
   * Record one boot's splash gate timeline (see `useBootGate`): per-gate times,
   * what released the splash, and whether the launch started in the
   * background. Sent as the `boot_splash` Firebase Performance trace, and
   * written to the console like the other timings.
   */
  recordBootTimeline: (timeline: BootTimeline) => void;
};

export type {StartupMark};
export default StartupMetrics;
